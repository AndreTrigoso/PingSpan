package db

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/AndreTrigoso/pingspan/backend/internal/models"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	// ErrNotFound se devuelve cuando no existe un recurso solicitado por ID.
	ErrNotFound = errors.New("resource not found")
	// ErrInvalidRange se devuelve cuando el parámetro de rango no es 1h, 24h ni 7d.
	ErrInvalidRange = errors.New("invalid range: expected 1h, 24h, or 7d")
)

// Repository encapsula las operaciones de lectura y escritura contra PostgreSQL.
type Repository struct {
	pool *pgxpool.Pool
}

// NewRepository crea un nuevo Repository respaldado por el pool de conexiones.
func NewRepository(pool *pgxpool.Pool) *Repository {
	return &Repository{pool: pool}
}

// GetActiveMonitors obtiene todos los monitores activos ordenados por ID.
func (r *Repository) GetActiveMonitors(ctx context.Context) ([]models.Monitor, error) {
	const query = `
		SELECT id, name, type, target, interval_seconds, timeout_ms, is_active, current_status, consecutive_failures, created_at
		FROM monitors
		WHERE is_active = true
		ORDER BY id ASC`

	rows, err := r.pool.Query(ctx, query)
	if err != nil {
		return nil, fmt.Errorf("query active monitors: %w", err)
	}
	defer rows.Close()

	monitors := make([]models.Monitor, 0)
	for rows.Next() {
		var m models.Monitor
		if err := rows.Scan(
			&m.ID,
			&m.Name,
			&m.Type,
			&m.Target,
			&m.IntervalSeconds,
			&m.TimeoutMs,
			&m.IsActive,
			&m.CurrentStatus,
			&m.ConsecutiveFailures,
			&m.CreatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan monitor: %w", err)
		}

		m.SyncDurations()
		monitors = append(monitors, m)
	}

	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate monitors: %w", err)
	}

	return monitors, nil
}

// GetMonitorsWithStats devuelve todos los monitores con su última latencia,
// fecha de último chequeo y porcentaje de uptime de las últimas 24 horas.
func (r *Repository) GetMonitorsWithStats(ctx context.Context) ([]models.MonitorWithStats, error) {
	const query = `
		SELECT
			m.id,
			m.name,
			m.type,
			m.target,
			m.interval_seconds,
			m.timeout_ms,
			m.is_active,
			m.current_status,
			m.consecutive_failures,
			m.created_at,
			latest.latency_ms AS last_latency_ms,
			latest.checked_at AS last_checked_at,
			COALESCE(stats.uptime_24h, 0) AS uptime_24h
		FROM monitors m
		LEFT JOIN LATERAL (
			SELECT latency_ms, checked_at
			FROM check_results cr
			WHERE cr.monitor_id = m.id
			ORDER BY cr.checked_at DESC
			LIMIT 1
		) latest ON true
		LEFT JOIN LATERAL (
			SELECT
				CASE
					WHEN COUNT(*) = 0 THEN 0::double precision
					ELSE ROUND((COUNT(*) FILTER (WHERE status = 'UP')::numeric * 100.0) / COUNT(*), 2)::double precision
				END AS uptime_24h
			FROM check_results cr
			WHERE cr.monitor_id = m.id
			  AND cr.checked_at >= NOW() - INTERVAL '24 hours'
		) stats ON true
		ORDER BY m.id ASC`

	rows, err := r.pool.Query(ctx, query)
	if err != nil {
		return nil, fmt.Errorf("query monitors with stats: %w", err)
	}
	defer rows.Close()

	monitors := make([]models.MonitorWithStats, 0)
	for rows.Next() {
		var m models.MonitorWithStats
		if err := rows.Scan(
			&m.ID,
			&m.Name,
			&m.Type,
			&m.Target,
			&m.IntervalSeconds,
			&m.TimeoutMs,
			&m.IsActive,
			&m.CurrentStatus,
			&m.ConsecutiveFailures,
			&m.CreatedAt,
			&m.LastLatencyMs,
			&m.LastCheckedAt,
			&m.Uptime24h,
		); err != nil {
			return nil, fmt.Errorf("scan monitor with stats: %w", err)
		}
		monitors = append(monitors, m)
	}

	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate monitors with stats: %w", err)
	}

	return monitors, nil
}

// CreateMonitor inserta un nuevo monitor en PostgreSQL y devuelve el registro creado.
func (r *Repository) CreateMonitor(ctx context.Context, m models.Monitor) (models.Monitor, error) {
	const query = `
		INSERT INTO monitors (name, type, target, interval_seconds, timeout_ms, is_active)
		VALUES ($1, $2, $3, $4, $5, $6)
		RETURNING id, name, type, target, interval_seconds, timeout_ms, is_active, current_status, consecutive_failures, created_at`

	var created models.Monitor
	err := r.pool.QueryRow(
		ctx,
		query,
		m.Name,
		m.Type,
		m.Target,
		m.IntervalSeconds,
		m.TimeoutMs,
		m.IsActive,
	).Scan(
		&created.ID,
		&created.Name,
		&created.Type,
		&created.Target,
		&created.IntervalSeconds,
		&created.TimeoutMs,
		&created.IsActive,
		&created.CurrentStatus,
		&created.ConsecutiveFailures,
		&created.CreatedAt,
	)
	if err != nil {
		return models.Monitor{}, fmt.Errorf("create monitor: %w", err)
	}

	created.SyncDurations()
	return created, nil
}

// UpdateMonitor actualiza la configuración de un monitor existente y devuelve el registro actualizado.
func (r *Repository) UpdateMonitor(ctx context.Context, m models.Monitor) (models.Monitor, error) {
	const query = `
		UPDATE monitors
		SET name = $1,
		    type = $2,
		    target = $3,
		    interval_seconds = $4,
		    timeout_ms = $5,
		    is_active = $6
		WHERE id = $7
		RETURNING id, name, type, target, interval_seconds, timeout_ms, is_active, current_status, consecutive_failures, created_at`

	var updated models.Monitor
	err := r.pool.QueryRow(
		ctx,
		query,
		m.Name,
		m.Type,
		m.Target,
		m.IntervalSeconds,
		m.TimeoutMs,
		m.IsActive,
		m.ID,
	).Scan(
		&updated.ID,
		&updated.Name,
		&updated.Type,
		&updated.Target,
		&updated.IntervalSeconds,
		&updated.TimeoutMs,
		&updated.IsActive,
		&updated.CurrentStatus,
		&updated.ConsecutiveFailures,
		&updated.CreatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return models.Monitor{}, ErrNotFound
		}
		return models.Monitor{}, fmt.Errorf("update monitor %d: %w", m.ID, err)
	}

	updated.SyncDurations()
	return updated, nil
}

// DeleteMonitor elimina un monitor (y en cascada sus check_results e incidents).
func (r *Repository) DeleteMonitor(ctx context.Context, id int) error {
	cmdTag, err := r.pool.Exec(ctx, `DELETE FROM monitors WHERE id = $1`, id)
	if err != nil {
		return fmt.Errorf("delete monitor %d: %w", id, err)
	}
	if cmdTag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// GetMonitorChecks devuelve los resultados históricos de un monitor filtrados por 1h, 24h o 7d,
// ordenados cronológicamente (ASC) para facilitar su graficación.
func (r *Repository) GetMonitorChecks(ctx context.Context, monitorID int, rangeStr string) ([]models.CheckResult, error) {
	dur, err := parseRangeDuration(rangeStr)
	if err != nil {
		return nil, err
	}

	exists, err := r.monitorExists(ctx, monitorID)
	if err != nil {
		return nil, err
	}
	if !exists {
		return nil, ErrNotFound
	}

	since := time.Now().Add(-dur)
	const query = `
		SELECT id, monitor_id, status, latency_ms, status_code, error_message, checked_at
		FROM check_results
		WHERE monitor_id = $1
		  AND checked_at >= $2
		ORDER BY checked_at ASC`

	rows, err := r.pool.Query(ctx, query, monitorID, since)
	if err != nil {
		return nil, fmt.Errorf("query monitor checks: %w", err)
	}
	defer rows.Close()

	results := make([]models.CheckResult, 0)
	for rows.Next() {
		var cr models.CheckResult
		if err := rows.Scan(
			&cr.ID,
			&cr.MonitorID,
			&cr.Status,
			&cr.LatencyMs,
			&cr.StatusCode,
			&cr.ErrorMessage,
			&cr.CheckedAt,
		); err != nil {
			return nil, fmt.Errorf("scan check result: %w", err)
		}
		results = append(results, cr)
	}

	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate check results: %w", err)
	}

	return results, nil
}

// GetMonitorStats calcula uptime, promedio, percentil 95, mínimo, máximo y total de chequeos en un rango.
func (r *Repository) GetMonitorStats(ctx context.Context, monitorID int, rangeStr string) (models.MonitorStats, error) {
	dur, err := parseRangeDuration(rangeStr)
	if err != nil {
		return models.MonitorStats{}, err
	}

	exists, err := r.monitorExists(ctx, monitorID)
	if err != nil {
		return models.MonitorStats{}, err
	}
	if !exists {
		return models.MonitorStats{}, ErrNotFound
	}

	since := time.Now().Add(-dur)
	const query = `
		SELECT
			COUNT(*) AS total_checks,
			COALESCE(
				ROUND((COUNT(*) FILTER (WHERE status = 'UP')::numeric * 100.0) / NULLIF(COUNT(*), 0), 2)::double precision,
				0
			) AS uptime_percent,
			COALESCE(ROUND(AVG(latency_ms)::numeric, 2)::double precision, 0) AS avg_latency_ms,
			COALESCE(ROUND((PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY latency_ms))::numeric, 2)::double precision, 0) AS p95_latency_ms,
			COALESCE(MIN(latency_ms), 0) AS min_latency_ms,
			COALESCE(MAX(latency_ms), 0) AS max_latency_ms
		FROM check_results
		WHERE monitor_id = $1
		  AND checked_at >= $2`

	stats := models.MonitorStats{
		MonitorID: monitorID,
		Range:     rangeStr,
	}

	err = r.pool.QueryRow(ctx, query, monitorID, since).Scan(
		&stats.TotalChecks,
		&stats.UptimePercent,
		&stats.AvgLatencyMs,
		&stats.P95LatencyMs,
		&stats.MinLatencyMs,
		&stats.MaxLatencyMs,
	)
	if err != nil {
		return models.MonitorStats{}, fmt.Errorf("query monitor stats: %w", err)
	}

	return stats, nil
}

// GetRecentIncidents devuelve los últimos incidentes con el nombre y target de su monitor.
func (r *Repository) GetRecentIncidents(ctx context.Context, limit int) ([]models.Incident, error) {
	if limit <= 0 {
		limit = 50
	}
	if limit > 200 {
		limit = 200
	}

	const query = `
		SELECT
			i.id,
			i.monitor_id,
			m.name AS monitor_name,
			m.target AS monitor_target,
			i.started_at,
			i.resolved_at,
			i.error_message
		FROM incidents i
		INNER JOIN monitors m ON m.id = i.monitor_id
		ORDER BY i.started_at DESC
		LIMIT $1`

	rows, err := r.pool.Query(ctx, query, limit)
	if err != nil {
		return nil, fmt.Errorf("query recent incidents: %w", err)
	}
	defer rows.Close()

	incidents := make([]models.Incident, 0)
	for rows.Next() {
		var inc models.Incident
		if err := rows.Scan(
			&inc.ID,
			&inc.MonitorID,
			&inc.MonitorName,
			&inc.MonitorTarget,
			&inc.StartedAt,
			&inc.ResolvedAt,
			&inc.ErrorMessage,
		); err != nil {
			return nil, fmt.Errorf("scan incident: %w", err)
		}
		incidents = append(incidents, inc)
	}

	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate incidents: %w", err)
	}

	return incidents, nil
}

// RecordCheckResult persiste el resultado del chequeo, actualiza el estado del monitor
// y abre o resuelve incidentes según la regla de fallos consecutivos dentro de una transacción.
func (r *Repository) RecordCheckResult(ctx context.Context, event models.CheckEvent) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin tx: %w", err)
	}
	defer tx.Rollback(ctx)

	// 1. Insertar el resultado en check_results.
	const insertResultQuery = `
		INSERT INTO check_results (monitor_id, status, latency_ms, status_code, error_message, checked_at)
		VALUES ($1, $2, $3, $4, $5, $6)`
	if _, err := tx.Exec(
		ctx,
		insertResultQuery,
		event.Monitor.ID,
		event.Result.Status,
		event.Result.LatencyMs,
		event.Result.StatusCode,
		event.Result.Error,
		event.CheckedAt,
	); err != nil {
		return fmt.Errorf("insert check_result: %w", err)
	}

	var (
		incidentOpened   bool
		incidentResolved bool
		consecutiveFails int
	)

	// 2 y 3. Actualizar monitors y aplicar la regla de incidentes.
	if event.Result.Status == "UP" {
		const updateUpQuery = `
			UPDATE monitors
			SET current_status = 'UP', consecutive_failures = 0
			WHERE id = $1`
		if _, err := tx.Exec(ctx, updateUpQuery, event.Monitor.ID); err != nil {
			return fmt.Errorf("update monitor UP: %w", err)
		}

		const resolveIncidentQuery = `
			UPDATE incidents
			SET resolved_at = NOW()
			WHERE monitor_id = $1 AND resolved_at IS NULL`
		cmdTag, err := tx.Exec(ctx, resolveIncidentQuery, event.Monitor.ID)
		if err != nil {
			return fmt.Errorf("resolve incident: %w", err)
		}
		incidentResolved = cmdTag.RowsAffected() > 0
	} else {
		const updateDownQuery = `
			UPDATE monitors
			SET current_status = 'DOWN', consecutive_failures = consecutive_failures + 1
			WHERE id = $1
			RETURNING consecutive_failures`
		if err := tx.QueryRow(ctx, updateDownQuery, event.Monitor.ID).Scan(&consecutiveFails); err != nil {
			return fmt.Errorf("update monitor DOWN: %w", err)
		}

		// Al llegar a 2 fallos consecutivos, abrimos un incidente si no existe uno abierto.
		if consecutiveFails >= 2 {
			var hasOpenIncident bool
			const checkOpenIncidentQuery = `
				SELECT EXISTS (
					SELECT 1 FROM incidents
					WHERE monitor_id = $1 AND resolved_at IS NULL
				)`
			if err := tx.QueryRow(ctx, checkOpenIncidentQuery, event.Monitor.ID).Scan(&hasOpenIncident); err != nil {
				return fmt.Errorf("check open incident: %w", err)
			}

			if !hasOpenIncident {
				const openIncidentQuery = `
					INSERT INTO incidents (monitor_id, started_at, error_message)
					VALUES ($1, $2, $3)`
				if _, err := tx.Exec(ctx, openIncidentQuery, event.Monitor.ID, event.CheckedAt, event.Result.Error); err != nil {
					return fmt.Errorf("open incident: %w", err)
				}
				incidentOpened = true
			}
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit check result tx: %w", err)
	}

	if incidentOpened {
		fmt.Printf("[INCIDENTE ABIERTO] %s (%s) registró %d fallos consecutivos: %s\n",
			event.Monitor.Name, event.Monitor.Target, consecutiveFails, event.Result.Error)
	}
	if incidentResolved {
		fmt.Printf("[INCIDENTE RESUELTO] %s (%s) volvió a responder UP\n",
			event.Monitor.Name, event.Monitor.Target)
	}

	return nil
}

func (r *Repository) monitorExists(ctx context.Context, monitorID int) (bool, error) {
	var exists bool
	if err := r.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM monitors WHERE id = $1)`, monitorID).Scan(&exists); err != nil {
		return false, fmt.Errorf("check monitor exists %d: %w", monitorID, err)
	}
	return exists, nil
}

func parseRangeDuration(rangeStr string) (time.Duration, error) {
	switch rangeStr {
	case "1h":
		return time.Hour, nil
	case "24h":
		return 24 * time.Hour, nil
	case "7d":
		return 7 * 24 * time.Hour, nil
	default:
		return 0, ErrInvalidRange
	}
}
