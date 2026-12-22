package scheduler

import (
	"context"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/AndreTrigoso/pingspan/backend/internal/checker"
	"github.com/AndreTrigoso/pingspan/backend/internal/models"
)

const (
	defaultInterval = 10 * time.Second
	defaultTimeout  = 5 * time.Second
)

// Scheduler coordina la ejecución concurrente y dinámica de los chequeos de cada monitor.
type Scheduler struct {
	initialMonitors []models.Monitor
	Results         chan models.CheckEvent

	mu      sync.Mutex
	baseCtx context.Context
	cancels map[int]context.CancelFunc
	stopped bool

	wg   sync.WaitGroup
	done chan struct{}
}

// New crea un Scheduler con los monitores iniciales y el canal donde se publicarán los eventos.
func New(monitors []models.Monitor, results chan models.CheckEvent) *Scheduler {
	return &Scheduler{
		initialMonitors: monitors,
		Results:         results,
		cancels:         make(map[int]context.CancelFunc),
		done:            make(chan struct{}),
	}
}

// Start inicializa el contexto base, lanza una goroutine por cada monitor inicial
// y coordina el apagado limpio global cuando el contexto se cancela (ej. Ctrl + C).
func (s *Scheduler) Start(ctx context.Context) {
	s.mu.Lock()
	s.baseCtx = ctx
	s.stopped = false
	s.mu.Unlock()

	for _, monitor := range s.initialMonitors {
		s.AddOrUpdate(monitor)
	}

	// Esperamos la señal de cancelación global para detener todas las goroutines y cerrar Results.
	go func() {
		<-ctx.Done()

		s.mu.Lock()
		s.stopped = true
		for id, cancel := range s.cancels {
			cancel()
			delete(s.cancels, id)
		}
		s.mu.Unlock()

		s.wg.Wait()
		close(s.Results)
		close(s.done)
	}()
}

// AddOrUpdate inicia la goroutine de un monitor nuevo o reinicia la existente con la nueva configuración.
func (s *Scheduler) AddOrUpdate(monitor models.Monitor) {
	monitor.SyncDurations()
	if monitor.Interval <= 0 {
		monitor.Interval = defaultInterval
	}
	if monitor.Timeout <= 0 {
		monitor.Timeout = defaultTimeout
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	if s.stopped || s.baseCtx == nil || s.baseCtx.Err() != nil {
		return
	}

	// Si ya existía una goroutine para este monitor, la cancelamos antes de lanzar la actualizada.
	if oldCancel, exists := s.cancels[monitor.ID]; exists {
		oldCancel()
		delete(s.cancels, monitor.ID)
	}

	monCtx, cancel := context.WithCancel(s.baseCtx)
	s.cancels[monitor.ID] = cancel

	// WaitGroup contabiliza cada goroutine activa para garantizar un cierre limpio.
	s.wg.Add(1)
	go s.runMonitor(monCtx, monitor)
}

// Remove cancela la goroutine asociada al monitorID y la elimina del mapa de cancelaciones.
func (s *Scheduler) Remove(monitorID int) {
	s.mu.Lock()
	defer s.mu.Unlock()

	if cancel, exists := s.cancels[monitorID]; exists {
		cancel()
		delete(s.cancels, monitorID)
	}
}

// Wait bloquea hasta que el apagado global del scheduler haya finalizado por completo.
func (s *Scheduler) Wait() {
	<-s.done
}

func (s *Scheduler) runMonitor(ctx context.Context, monitor models.Monitor) {
	defer s.wg.Done()

	// Ejecutamos un chequeo inmediato al arrancar sin esperar al primer tick.
	s.executeAndEmit(ctx, monitor)

	// Ticker dispara una señal periódica cada monitor.Interval para repetir el chequeo.
	ticker := time.NewTicker(monitor.Interval)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			// ctx.Done() se cierra al eliminar/actualizar el monitor o al cancelar la aplicación.
			return
		case <-ticker.C:
			s.executeAndEmit(ctx, monitor)
		}
	}
}

func (s *Scheduler) executeAndEmit(ctx context.Context, monitor models.Monitor) {
	if ctx.Err() != nil {
		return
	}

	result := runCheck(ctx, monitor)
	event := models.CheckEvent{
		Monitor:   monitor,
		Result:    result,
		CheckedAt: time.Now(),
	}

	// Respetamos ctx.Done() al enviar al canal para evitar bloqueos durante actualizaciones o apagado.
	select {
	case s.Results <- event:
	case <-ctx.Done():
	}
}

func runCheck(ctx context.Context, monitor models.Monitor) checker.Result {
	switch strings.ToLower(monitor.Type) {
	case models.MonitorTypeHTTP:
		return checker.CheckHTTP(ctx, monitor.Target, monitor.Timeout)
	case models.MonitorTypeTCP:
		return checker.CheckTCP(ctx, monitor.Target, monitor.Timeout)
	case models.MonitorTypeDNS:
		return checker.CheckDNS(ctx, monitor.Target, monitor.Timeout)
	default:
		return checker.Result{
			Status: "DOWN",
			Error:  fmt.Sprintf("unsupported monitor type: %s", monitor.Type),
		}
	}
}
