package models

import (
	"time"

	"github.com/AndreTrigoso/pingspan/backend/internal/checker"
)

const (
	MonitorTypeHTTP = "http"
	MonitorTypeTCP  = "tcp"
	MonitorTypeDNS  = "dns"
)

// Monitor define la configuración y estado actual de un servicio a monitorear.
type Monitor struct {
	ID                  int           `json:"id"`
	Name                string        `json:"name"`
	Type                string        `json:"type"` // "http" | "tcp" | "dns"
	Target              string        `json:"target"`
	Interval            time.Duration `json:"-"`
	Timeout             time.Duration `json:"-"`
	IntervalSeconds     int           `json:"interval_seconds"`
	TimeoutMs           int           `json:"timeout_ms"`
	IsActive            bool          `json:"is_active"`
	CurrentStatus       string        `json:"current_status"`
	ConsecutiveFailures int           `json:"consecutive_failures"`
	CreatedAt           time.Time     `json:"created_at"`
}

// SyncDurations sincroniza Interval y Timeout a partir de IntervalSeconds y TimeoutMs.
func (m *Monitor) SyncDurations() {
	if m.IntervalSeconds > 0 {
		m.Interval = time.Duration(m.IntervalSeconds) * time.Second
	}
	if m.TimeoutMs > 0 {
		m.Timeout = time.Duration(m.TimeoutMs) * time.Millisecond
	}
}

// MonitorWithStats extiende Monitor con métricas resumidas para el listado principal.
type MonitorWithStats struct {
	ID                  int        `json:"id"`
	Name                string     `json:"name"`
	Type                string     `json:"type"`
	Target              string     `json:"target"`
	IntervalSeconds     int        `json:"interval_seconds"`
	TimeoutMs           int        `json:"timeout_ms"`
	IsActive            bool       `json:"is_active"`
	CurrentStatus       string     `json:"current_status"`
	ConsecutiveFailures int        `json:"consecutive_failures"`
	CreatedAt           time.Time  `json:"created_at"`
	LastLatencyMs       *int       `json:"last_latency_ms"`
	LastCheckedAt       *time.Time `json:"last_checked_at"`
	Uptime24h           float64    `json:"uptime_24h"`
}

// CheckResult representa una fila histórica almacenada en check_results.
type CheckResult struct {
	ID           int64     `json:"id"`
	MonitorID    int       `json:"monitor_id"`
	Status       string    `json:"status"`
	LatencyMs    int       `json:"latency_ms"`
	StatusCode   int       `json:"status_code"`
	ErrorMessage string    `json:"error_message"`
	CheckedAt    time.Time `json:"checked_at"`
}

// MonitorStats resume la disponibilidad y percentiles de latencia en un rango de tiempo.
type MonitorStats struct {
	MonitorID     int     `json:"monitor_id"`
	Range         string  `json:"range"`
	UptimePercent float64 `json:"uptime_percent"`
	AvgLatencyMs  float64 `json:"avg_latency_ms"`
	P95LatencyMs  float64 `json:"p95_latency_ms"`
	MinLatencyMs  int     `json:"min_latency_ms"`
	MaxLatencyMs  int     `json:"max_latency_ms"`
	TotalChecks   int     `json:"total_checks"`
}

// Incident representa un incidente abierto o resuelto junto a datos del monitor asociado.
type Incident struct {
	ID            int        `json:"id"`
	MonitorID     int        `json:"monitor_id"`
	MonitorName   string     `json:"monitor_name"`
	MonitorTarget string     `json:"monitor_target"`
	StartedAt     time.Time  `json:"started_at"`
	ResolvedAt    *time.Time `json:"resolved_at"`
	ErrorMessage  string     `json:"error_message"`
}

// CheckEvent agrupa un monitor con el resultado de un chequeo y la marca de tiempo en que ocurrió.
type CheckEvent struct {
	Monitor   Monitor        `json:"monitor"`
	Result    checker.Result `json:"result"`
	CheckedAt time.Time      `json:"checked_at"`
}

// WSCheckEvent es el payload JSON enviado por WebSocket a los clientes conectados en cada chequeo.
type WSCheckEvent struct {
	Type          string    `json:"type"`
	MonitorID     int       `json:"monitor_id"`
	MonitorName   string    `json:"monitor_name"`
	MonitorType   string    `json:"monitor_type"`
	MonitorTarget string    `json:"monitor_target"`
	Status        string    `json:"status"`
	LatencyMs     int64     `json:"latency_ms"`
	StatusCode    int       `json:"status_code"`
	Error         string    `json:"error,omitempty"`
	CheckedAt     time.Time `json:"checked_at"`
}

// NewWSCheckEvent construye un WSCheckEvent listo para transmitir por WebSocket.
func NewWSCheckEvent(event CheckEvent) WSCheckEvent {
	return WSCheckEvent{
		Type:          "check_result",
		MonitorID:     event.Monitor.ID,
		MonitorName:   event.Monitor.Name,
		MonitorType:   event.Monitor.Type,
		MonitorTarget: event.Monitor.Target,
		Status:        event.Result.Status,
		LatencyMs:     event.Result.LatencyMs,
		StatusCode:    event.Result.StatusCode,
		Error:         event.Result.Error,
		CheckedAt:     event.CheckedAt,
	}
}
