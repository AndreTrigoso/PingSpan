package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"time"

	"github.com/AndreTrigoso/pingspan/backend/internal/api"
	"github.com/AndreTrigoso/pingspan/backend/internal/config"
	"github.com/AndreTrigoso/pingspan/backend/internal/db"
	"github.com/AndreTrigoso/pingspan/backend/internal/models"
	"github.com/AndreTrigoso/pingspan/backend/internal/scheduler"
	"github.com/AndreTrigoso/pingspan/backend/internal/ws"
)

func main() {
	cfg := config.Load()

	// Escuchamos Ctrl + C (os.Interrupt) para coordinar un apagado limpio de toda la aplicación.
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()

	// 1. Conectar a PostgreSQL, ejecutar migraciones y sembrar monitores por defecto si está vacío.
	pool, err := db.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("Error conectando a PostgreSQL: %v", err)
	}
	defer pool.Close()

	if err := db.Migrate(ctx, pool); err != nil {
		log.Fatalf("Error ejecutando migraciones: %v", err)
	}

	if err := db.SeedDefaultMonitors(ctx, pool); err != nil {
		log.Fatalf("Error sembrando monitores iniciales: %v", err)
	}

	// 2. Cargar monitores activos desde PostgreSQL.
	repo := db.NewRepository(pool)
	monitors, err := repo.GetActiveMonitors(ctx)
	if err != nil {
		log.Fatalf("Error cargando monitores activos: %v", err)
	}

	// 3. Arrancar el Hub de WebSockets y el Scheduler dinámico.
	hub := ws.NewHub()
	go hub.Run(ctx)

	results := make(chan models.CheckEvent, 100)
	sched := scheduler.New(monitors, results)
	sched.Start(ctx)

	// 4. Arrancar el servidor HTTP (API REST + /ws) en una goroutine.
	addr := ":" + cfg.Port
	httpServer := api.NewHTTPServer(addr, repo, sched, hub)

	httpDone := make(chan struct{})
	go func() {
		defer close(httpDone)
		fmt.Printf("=== PingSpan API + WS escuchando en http://localhost:%s (%d monitores activos) ===\n", cfg.Port, len(monitors))
		if err := httpServer.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Printf("Error en servidor HTTP: %v", err)
			stop()
		}
	}()

	// Apagado controlado del servidor HTTP en cuanto se reciba Ctrl + C.
	shutdownDone := make(chan struct{})
	go func() {
		defer close(shutdownDone)
		<-ctx.Done()

		shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()

		if err := httpServer.Shutdown(shutdownCtx); err != nil {
			log.Printf("Error deteniendo servidor HTTP: %v", err)
		}
	}()

	// 5. Consumir eventos del scheduler, persistirlos en PostgreSQL y transmitirlos por WebSocket.
	for event := range sched.Results {
		saveCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		if err := repo.RecordCheckResult(saveCtx, event); err != nil {
			log.Printf("Error guardando resultado de %s: %v", event.Monitor.Name, err)
		}
		cancel()

		hub.Broadcast(models.NewWSCheckEvent(event))

		line := fmt.Sprintf(
			"[%s] %-14s (%-4s) | Status: %-4s | Latency: %dms",
			event.CheckedAt.Format("15:04:05"),
			event.Monitor.Name,
			strings.ToUpper(event.Monitor.Type),
			event.Result.Status,
			event.Result.LatencyMs,
		)
		if event.Result.StatusCode != 0 {
			line += fmt.Sprintf(" | HTTP: %d", event.Result.StatusCode)
		}
		if event.Result.Error != "" {
			line += fmt.Sprintf(" | Error: %s", event.Result.Error)
		}
		fmt.Println(line)
	}

	// Esperamos el cierre del scheduler y del servidor HTTP; PostgreSQL se cierra vía defer pool.Close().
	sched.Wait()
	<-shutdownDone
	<-httpDone
	fmt.Println("Servidor HTTP, WebSocket Hub, Scheduler y PostgreSQL detenidos limpiamente. Hasta pronto.")
}
