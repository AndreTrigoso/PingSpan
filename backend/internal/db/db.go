package db

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Connect inicializa un pool de conexiones a PostgreSQL y verifica la conectividad con Ping.
func Connect(ctx context.Context, databaseURL string) (*pgxpool.Pool, error) {
	pool, err := pgxpool.New(ctx, databaseURL)
	if err != nil {
		return nil, fmt.Errorf("create pgx pool: %w", err)
	}

	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("ping postgres: %w", err)
	}

	return pool, nil
}

// Migrate crea las tablas e índices base de PingSpan si todavía no existen.
func Migrate(ctx context.Context, pool *pgxpool.Pool) error {
	queries := []string{
		`CREATE TABLE IF NOT EXISTS monitors (
			id SERIAL PRIMARY KEY,
			name VARCHAR(255) NOT NULL,
			type VARCHAR(20) NOT NULL,
			target TEXT NOT NULL,
			interval_seconds INT NOT NULL,
			timeout_ms INT NOT NULL,
			is_active BOOLEAN NOT NULL DEFAULT true,
			current_status VARCHAR(20) NOT NULL DEFAULT 'UNKNOWN',
			consecutive_failures INT NOT NULL DEFAULT 0,
			created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
		);`,
		`CREATE TABLE IF NOT EXISTS check_results (
			id BIGSERIAL PRIMARY KEY,
			monitor_id INT NOT NULL REFERENCES monitors(id) ON DELETE CASCADE,
			status VARCHAR(20) NOT NULL,
			latency_ms INT NOT NULL,
			status_code INT NOT NULL DEFAULT 0,
			error_message TEXT NOT NULL DEFAULT '',
			checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
		);`,
		`CREATE INDEX IF NOT EXISTS idx_check_results_monitor_time
			ON check_results(monitor_id, checked_at DESC);`,
		`CREATE TABLE IF NOT EXISTS incidents (
			id SERIAL PRIMARY KEY,
			monitor_id INT NOT NULL REFERENCES monitors(id) ON DELETE CASCADE,
			started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
			resolved_at TIMESTAMPTZ,
			error_message TEXT NOT NULL DEFAULT ''
		);`,
	}

	for _, query := range queries {
		if _, err := pool.Exec(ctx, query); err != nil {
			return fmt.Errorf("run migration: %w", err)
		}
	}

	return nil
}

// SeedDefaultMonitors inserta los 3 monitores iniciales únicamente si la tabla monitors está vacía.
func SeedDefaultMonitors(ctx context.Context, pool *pgxpool.Pool) error {
	var count int
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM monitors`).Scan(&count); err != nil {
		return fmt.Errorf("count monitors: %w", err)
	}

	if count > 0 {
		return nil
	}

	defaults := []struct {
		name            string
		monitorType     string
		target          string
		intervalSeconds int
		timeoutMs       int
	}{
		{
			name:            "Google",
			monitorType:     "http",
			target:          "https://www.google.com",
			intervalSeconds: 10,
			timeoutMs:       5000,
		},
		{
			name:            "Cloudflare DNS",
			monitorType:     "tcp",
			target:          "1.1.1.1:53",
			intervalSeconds: 12,
			timeoutMs:       5000,
		},
		{
			name:            "ULima",
			monitorType:     "dns",
			target:          "ulima.edu.pe",
			intervalSeconds: 15,
			timeoutMs:       5000,
		},
	}

	const insertQuery = `
		INSERT INTO monitors (name, type, target, interval_seconds, timeout_ms)
		VALUES ($1, $2, $3, $4, $5)`

	for _, m := range defaults {
		if _, err := pool.Exec(ctx, insertQuery, m.name, m.monitorType, m.target, m.intervalSeconds, m.timeoutMs); err != nil {
			return fmt.Errorf("seed monitor %q: %w", m.name, err)
		}
	}

	return nil
}
