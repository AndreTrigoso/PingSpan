package api

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/AndreTrigoso/pingspan/backend/internal/db"
	"github.com/AndreTrigoso/pingspan/backend/internal/models"
	"github.com/AndreTrigoso/pingspan/backend/internal/scheduler"
	"github.com/AndreTrigoso/pingspan/backend/internal/ws"
)

// Server encapsula las dependencias HTTP de la API REST y WebSocket de PingSpan.
type Server struct {
	repo      *db.Repository
	scheduler *scheduler.Scheduler
	hub       *ws.Hub
}

// NewHTTPServer construye un *http.Server configurado con todas las rutas y middleware CORS.
func NewHTTPServer(addr string, repo *db.Repository, sched *scheduler.Scheduler, hub *ws.Hub) *http.Server {
	s := &Server{
		repo:      repo,
		scheduler: sched,
		hub:       hub,
	}

	return &http.Server{
		Addr:              addr,
		Handler:           corsMiddleware(s.routes()),
		ReadHeaderTimeout: 10 * time.Second,
	}
}

func (s *Server) routes() http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /api/health", s.handleHealth)
	mux.HandleFunc("GET /api/monitors", s.handleListMonitors)
	mux.HandleFunc("POST /api/monitors", s.handleCreateMonitor)
	mux.HandleFunc("PUT /api/monitors/{id}", s.handleUpdateMonitor)
	mux.HandleFunc("DELETE /api/monitors/{id}", s.handleDeleteMonitor)
	mux.HandleFunc("GET /api/monitors/{id}/checks", s.handleGetMonitorChecks)
	mux.HandleFunc("GET /api/monitors/{id}/stats", s.handleGetMonitorStats)
	mux.HandleFunc("GET /api/incidents", s.handleListIncidents)
	mux.HandleFunc("GET /ws", s.hub.ServeWS)

	return mux
}

func corsMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin == "http://localhost:5173" {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Vary", "Origin")
		}
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")

		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}

		next.ServeHTTP(w, r)
	})
}

type monitorPayload struct {
	Name            string `json:"name"`
	Type            string `json:"type"`
	Target          string `json:"target"`
	IntervalSeconds int    `json:"interval_seconds"`
	TimeoutMs       int    `json:"timeout_ms"`
	IsActive        *bool  `json:"is_active"`
}

func (p monitorPayload) toMonitor() (models.Monitor, error) {
	name := strings.TrimSpace(p.Name)
	if name == "" {
		return models.Monitor{}, errors.New("name is required")
	}

	monType := strings.ToLower(strings.TrimSpace(p.Type))
	switch monType {
	case models.MonitorTypeHTTP, models.MonitorTypeTCP, models.MonitorTypeDNS:
	default:
		return models.Monitor{}, errors.New("type must be one of: http, tcp, dns")
	}

	target := strings.TrimSpace(p.Target)
	if target == "" {
		return models.Monitor{}, errors.New("target is required")
	}

	intervalSeconds := p.IntervalSeconds
	if intervalSeconds == 0 {
		intervalSeconds = 30
	}
	if intervalSeconds < 5 {
		return models.Monitor{}, errors.New("interval_seconds must be at least 5")
	}

	timeoutMs := p.TimeoutMs
	if timeoutMs == 0 {
		timeoutMs = 5000
	}
	if timeoutMs < 500 {
		return models.Monitor{}, errors.New("timeout_ms must be at least 500")
	}

	isActive := true
	if p.IsActive != nil {
		isActive = *p.IsActive
	}

	m := models.Monitor{
		Name:            name,
		Type:            monType,
		Target:          target,
		IntervalSeconds: intervalSeconds,
		TimeoutMs:       timeoutMs,
		IsActive:        isActive,
	}
	m.SyncDurations()
	return m, nil
}

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"status":    "ok",
		"timestamp": time.Now().UTC(),
	})
}

func (s *Server) handleListMonitors(w http.ResponseWriter, r *http.Request) {
	monitors, err := s.repo.GetMonitorsWithStats(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load monitors")
		return
	}
	writeJSON(w, http.StatusOK, monitors)
}

func (s *Server) handleCreateMonitor(w http.ResponseWriter, r *http.Request) {
	var payload monitorPayload
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}

	monitor, err := payload.toMonitor()
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	created, err := s.repo.CreateMonitor(r.Context(), monitor)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create monitor")
		return
	}

	if created.IsActive {
		s.scheduler.AddOrUpdate(created)
	}

	writeJSON(w, http.StatusCreated, created)
}

func (s *Server) handleUpdateMonitor(w http.ResponseWriter, r *http.Request) {
	id, err := parseIDParam(r)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid monitor id")
		return
	}

	var payload monitorPayload
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}

	monitor, err := payload.toMonitor()
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	monitor.ID = id

	updated, err := s.repo.UpdateMonitor(r.Context(), monitor)
	if err != nil {
		if errors.Is(err, db.ErrNotFound) {
			writeError(w, http.StatusNotFound, "monitor not found")
			return
		}
		writeError(w, http.StatusInternalServerError, "failed to update monitor")
		return
	}

	if updated.IsActive {
		s.scheduler.AddOrUpdate(updated)
	} else {
		s.scheduler.Remove(updated.ID)
	}

	writeJSON(w, http.StatusOK, updated)
}

func (s *Server) handleDeleteMonitor(w http.ResponseWriter, r *http.Request) {
	id, err := parseIDParam(r)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid monitor id")
		return
	}

	if err := s.repo.DeleteMonitor(r.Context(), id); err != nil {
		if errors.Is(err, db.ErrNotFound) {
			writeError(w, http.StatusNotFound, "monitor not found")
			return
		}
		writeError(w, http.StatusInternalServerError, "failed to delete monitor")
		return
	}

	s.scheduler.Remove(id)
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleGetMonitorChecks(w http.ResponseWriter, r *http.Request) {
	id, err := parseIDParam(r)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid monitor id")
		return
	}

	rangeStr := r.URL.Query().Get("range")
	if rangeStr == "" {
		rangeStr = "1h"
	}

	checks, err := s.repo.GetMonitorChecks(r.Context(), id, rangeStr)
	if err != nil {
		switch {
		case errors.Is(err, db.ErrInvalidRange):
			writeError(w, http.StatusBadRequest, err.Error())
		case errors.Is(err, db.ErrNotFound):
			writeError(w, http.StatusNotFound, "monitor not found")
		default:
			writeError(w, http.StatusInternalServerError, "failed to load monitor checks")
		}
		return
	}

	writeJSON(w, http.StatusOK, checks)
}

func (s *Server) handleGetMonitorStats(w http.ResponseWriter, r *http.Request) {
	id, err := parseIDParam(r)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid monitor id")
		return
	}

	rangeStr := r.URL.Query().Get("range")
	if rangeStr == "" {
		rangeStr = "24h"
	}

	stats, err := s.repo.GetMonitorStats(r.Context(), id, rangeStr)
	if err != nil {
		switch {
		case errors.Is(err, db.ErrInvalidRange):
			writeError(w, http.StatusBadRequest, err.Error())
		case errors.Is(err, db.ErrNotFound):
			writeError(w, http.StatusNotFound, "monitor not found")
		default:
			writeError(w, http.StatusInternalServerError, "failed to load monitor stats")
		}
		return
	}

	writeJSON(w, http.StatusOK, stats)
}

func (s *Server) handleListIncidents(w http.ResponseWriter, r *http.Request) {
	limit := 50
	if rawLimit := r.URL.Query().Get("limit"); rawLimit != "" {
		parsed, err := strconv.Atoi(rawLimit)
		if err != nil || parsed <= 0 {
			writeError(w, http.StatusBadRequest, "invalid limit query parameter")
			return
		}
		limit = parsed
	}

	incidents, err := s.repo.GetRecentIncidents(r.Context(), limit)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load incidents")
		return
	}

	writeJSON(w, http.StatusOK, incidents)
}

func parseIDParam(r *http.Request) (int, error) {
	id, err := strconv.Atoi(r.PathValue("id"))
	if err != nil || id <= 0 {
		return 0, errors.New("invalid id")
	}
	return id, nil
}

func writeJSON(w http.ResponseWriter, status int, data any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(data)
}

func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}
