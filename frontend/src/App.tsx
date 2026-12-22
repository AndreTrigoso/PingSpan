import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, Plus, RefreshCw } from 'lucide-react'
import {
  createMonitor,
  deleteMonitor,
  getIncidents,
  getMonitorChecks,
  getMonitors,
  getMonitorStats,
  updateMonitor,
} from './api/client'
import { CreateMonitorModal } from './components/CreateMonitorModal'
import { Header } from './components/Header'
import { IncidentsList } from './components/IncidentsList'
import { MonitorCard } from './components/MonitorCard'
import { MonitorDetailPanel } from './components/MonitorDetailPanel'
import { usePingSpanWS } from './hooks/usePingSpanWS'
import type {
  CheckResult,
  Incident,
  MonitorPayload,
  MonitorStats,
  MonitorWithStats,
  TimeRange,
  WSCheckEvent,
} from './types/pingspan'
import { rangeToMs } from './utils/format'

export function App() {
  const [monitors, setMonitors] = useState<MonitorWithStats[]>([])
  const [incidents, setIncidents] = useState<Incident[]>([])
  const [selectedMonitorId, setSelectedMonitorId] = useState<number | null>(null)
  const [range, setRange] = useState<TimeRange>('1h')
  const [checks, setChecks] = useState<CheckResult[]>([])
  const [stats, setStats] = useState<MonitorStats | null>(null)

  const [isInitialLoading, setIsInitialLoading] = useState(true)
  const [isDetailLoading, setIsDetailLoading] = useState(false)
  const [busyMonitorId, setBusyMonitorId] = useState<number | null>(null)
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const selectedMonitorIdRef = useRef<number | null>(selectedMonitorId)
  const rangeRef = useRef<TimeRange>(range)

  useEffect(() => {
    selectedMonitorIdRef.current = selectedMonitorId
  }, [selectedMonitorId])

  useEffect(() => {
    rangeRef.current = range
  }, [range])

  const loadDashboard = useCallback(async () => {
    try {
      const [monitorsData, incidentsData] = await Promise.all([getMonitors(), getIncidents()])
      setMonitors(monitorsData)
      setIncidents(incidentsData)
      setErrorMessage(null)

      setSelectedMonitorId((prev) => {
        if (prev !== null && monitorsData.some((m) => m.id === prev)) {
          return prev
        }
        return monitorsData[0]?.id ?? null
      })
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? `No se pudo conectar con el backend (${err.message}). Verifica que el servidor Go esté corriendo en http://localhost:8080.`
          : 'No se pudo conectar con el backend.',
      )
    } finally {
      setIsInitialLoading(false)
    }
  }, [])

  const loadMonitorDetail = useCallback(async (monitorId: number, currentRange: TimeRange) => {
    setIsDetailLoading(true)
    try {
      const [checksData, statsData] = await Promise.all([
        getMonitorChecks(monitorId, currentRange),
        getMonitorStats(monitorId, currentRange),
      ])
      if (selectedMonitorIdRef.current === monitorId && rangeRef.current === currentRange) {
        setChecks(checksData)
        setStats(statsData)
      }
    } catch {
      // Errors are surfaced on dashboard reload; avoid flickering detail panel on transient glitches
    } finally {
      setIsDetailLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadDashboard()
  }, [loadDashboard])

  useEffect(() => {
    if (selectedMonitorId === null) {
      setChecks([])
      setStats(null)
      return
    }
    void loadMonitorDetail(selectedMonitorId, range)
  }, [selectedMonitorId, range, loadMonitorDetail])

  // Real-time WebSocket event handler
  const handleWSEvent = useCallback((event: WSCheckEvent) => {
    let shouldRefreshIncidents = false

    setMonitors((prev) =>
      prev.map((m) => {
        if (m.id !== event.monitor_id) return m
        const prevStatus = m.current_status
        const nextConsecutiveFailures = event.status === 'UP' ? 0 : m.consecutive_failures + 1

        if (prevStatus !== event.status || nextConsecutiveFailures === 2) {
          shouldRefreshIncidents = true
        }

        return {
          ...m,
          current_status: event.status,
          last_latency_ms: event.latency_ms,
          last_checked_at: event.checked_at,
          consecutive_failures: nextConsecutiveFailures,
        }
      }),
    )

    // Append live point to the detail chart if the event belongs to the selected monitor
    if (selectedMonitorIdRef.current === event.monitor_id) {
      const activeRange = rangeRef.current
      const cutoffMs = Date.now() - rangeToMs(activeRange)
      const livePoint: CheckResult = {
        id: Date.now(),
        monitor_id: event.monitor_id,
        status: event.status,
        latency_ms: event.latency_ms,
        status_code: event.status_code,
        error_message: event.error ?? '',
        checked_at: event.checked_at,
      }

      setChecks((prev) => {
        const filtered = prev.filter((item) => new Date(item.checked_at).getTime() >= cutoffMs)
        return [...filtered, livePoint]
      })

      // Refresh exact p95 / uptime stats from PostgreSQL in background
      void getMonitorStats(event.monitor_id, activeRange)
        .then((freshStats) => {
          if (
            selectedMonitorIdRef.current === event.monitor_id &&
            rangeRef.current === activeRange
          ) {
            setStats(freshStats)
          }
        })
        .catch(() => {})
    }

    if (shouldRefreshIncidents) {
      void Promise.all([getIncidents(), getMonitors()])
        .then(([freshIncidents, freshMonitors]) => {
          setIncidents(freshIncidents)
          setMonitors(freshMonitors)
        })
        .catch(() => {})
    }
  }, [])

  const { status: wsStatus } = usePingSpanWS({
    onEvent: handleWSEvent,
    onReconnect: () => {
      void loadDashboard()
      if (selectedMonitorIdRef.current !== null) {
        void loadMonitorDetail(selectedMonitorIdRef.current, rangeRef.current)
      }
    },
  })

  const selectedMonitor = useMemo(
    () => monitors.find((m) => m.id === selectedMonitorId) ?? null,
    [monitors, selectedMonitorId],
  )

  const activeMonitors = useMemo(() => monitors.filter((m) => m.is_active), [monitors])
  const onlineCount = useMemo(
    () => activeMonitors.filter((m) => m.current_status === 'UP').length,
    [activeMonitors],
  )

  const handleCreateMonitor = async (payload: MonitorPayload) => {
    const created = await createMonitor(payload)
    await loadDashboard()
    setSelectedMonitorId(created.id)
  }

  const handleToggleActive = async (monitor: MonitorWithStats) => {
    setBusyMonitorId(monitor.id)
    try {
      await updateMonitor(monitor.id, {
        name: monitor.name,
        type: monitor.type,
        target: monitor.target,
        interval_seconds: monitor.interval_seconds,
        timeout_ms: monitor.timeout_ms,
        is_active: !monitor.is_active,
      })
      await loadDashboard()
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Error al actualizar el monitor.')
    } finally {
      setBusyMonitorId(null)
    }
  }

  const handleDeleteMonitor = async (monitor: MonitorWithStats) => {
    const confirmed = window.confirm(
      `¿Eliminar el monitor "${monitor.name}" (${monitor.target}) y todo su historial?`,
    )
    if (!confirmed) return

    setBusyMonitorId(monitor.id)
    try {
      await deleteMonitor(monitor.id)
      await loadDashboard()
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Error al eliminar el monitor.')
    } finally {
      setBusyMonitorId(null)
    }
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <Header
        wsStatus={wsStatus}
        onlineCount={onlineCount}
        totalCount={activeMonitors.length}
        onOpenCreateModal={() => setIsCreateModalOpen(true)}
      />

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        {/* Error Banner */}
        {errorMessage && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            <div className="flex items-center gap-2.5">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadDashboard()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-rose-400/30 bg-rose-500/15 px-3 py-1 text-xs font-medium text-rose-200 transition hover:bg-rose-500/25"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reintentar
            </button>
          </div>
        )}

        {/* Monitors Grid */}
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">
              Monitores ({monitors.length})
            </h2>
            {monitors.length > activeMonitors.length && (
              <span className="font-mono text-xs text-zinc-500">
                {monitors.length - activeMonitors.length} pausado(s)
              </span>
            )}
          </div>

          {isInitialLoading ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="h-44 animate-pulse rounded-xl border border-zinc-800/70 bg-zinc-900/40"
                />
              ))}
            </div>
          ) : monitors.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-zinc-800 bg-zinc-900/30 px-6 py-12 text-center">
              <p className="text-sm font-medium text-zinc-300">No hay monitores configurados</p>
              <p className="mt-1 text-xs text-zinc-500">
                Crea tu primer monitor HTTP, TCP o DNS para empezar a medir latencia y uptime.
              </p>
              <button
                type="button"
                onClick={() => setIsCreateModalOpen(true)}
                className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400"
              >
                <Plus className="h-4 w-4" />
                Nuevo Monitor
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {monitors.map((monitor) => (
                <MonitorCard
                  key={monitor.id}
                  monitor={monitor}
                  isSelected={monitor.id === selectedMonitorId}
                  isBusy={busyMonitorId === monitor.id}
                  onSelect={(id) => setSelectedMonitorId(id)}
                  onToggleActive={(m) => void handleToggleActive(m)}
                  onDelete={(m) => void handleDeleteMonitor(m)}
                />
              ))}
            </div>
          )}
        </section>

        {/* Detail Panel with KPIs & Live Recharts Chart */}
        <MonitorDetailPanel
          monitor={selectedMonitor}
          range={range}
          checks={checks}
          stats={stats}
          isLoading={isDetailLoading}
          onRangeChange={setRange}
        />

        {/* Recent Incidents */}
        <IncidentsList incidents={incidents} isLoading={isInitialLoading} />
      </main>

      <CreateMonitorModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSubmit={handleCreateMonitor}
      />
    </div>
  )
}

export default App
