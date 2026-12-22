import { Clock, Globe, Network, Pause, Play, Server, Trash2 } from 'lucide-react'
import type { MonitorType, MonitorWithStats } from '../types/pingspan'
import {
  formatRelativeTime,
  getLatencyColorClass,
  getUptimeColorClass,
} from '../utils/format'

interface MonitorCardProps {
  monitor: MonitorWithStats
  isSelected: boolean
  isBusy: boolean
  onSelect: (id: number) => void
  onToggleActive: (monitor: MonitorWithStats) => void
  onDelete: (monitor: MonitorWithStats) => void
}

const TYPE_STYLES: Record<MonitorType, { label: string; className: string }> = {
  http: {
    label: 'HTTP',
    className: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
  },
  tcp: {
    label: 'TCP',
    className: 'border-violet-500/30 bg-violet-500/10 text-violet-300',
  },
  dns: {
    label: 'DNS',
    className: 'border-cyan-500/30 bg-cyan-500/10 text-cyan-300',
  },
}

function TypeIcon({ type }: { type: MonitorType }) {
  switch (type) {
    case 'http':
      return <Globe className="h-3.5 w-3.5" />
    case 'tcp':
      return <Server className="h-3.5 w-3.5" />
    case 'dns':
      return <Network className="h-3.5 w-3.5" />
  }
}

export function MonitorCard({
  monitor,
  isSelected,
  isBusy,
  onSelect,
  onToggleActive,
  onDelete,
}: MonitorCardProps) {
  const typeBadge = TYPE_STYLES[monitor.type] ?? TYPE_STYLES.http
  const isUp = monitor.is_active && monitor.current_status === 'UP'
  const isDown = monitor.is_active && monitor.current_status === 'DOWN'
  const isPaused = !monitor.is_active

  const latencyColor = isPaused
    ? 'text-zinc-500'
    : getLatencyColorClass(monitor.last_latency_ms, monitor.current_status)

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(monitor.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onSelect(monitor.id)
        }
      }}
      className={`group relative flex cursor-pointer flex-col justify-between rounded-xl border p-4 text-left transition-all duration-150 outline-none ${
        isSelected
          ? 'border-emerald-500/60 bg-zinc-900 shadow-lg shadow-emerald-950/20 ring-1 ring-emerald-500/25'
          : 'border-zinc-800/80 bg-zinc-900/55 hover:border-zinc-700 hover:bg-zinc-900/85'
      } ${isPaused ? 'opacity-75' : ''}`}
    >
      {/* Top row: Name + Type + Status badge */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-sm font-semibold text-zinc-100">{monitor.name}</h3>
            <span
              className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wide ${typeBadge.className}`}
            >
              <TypeIcon type={monitor.type} />
              {typeBadge.label}
            </span>
          </div>
          <p
            className="mt-1 truncate font-mono text-xs text-zinc-400"
            title={monitor.target}
          >
            {monitor.target}
          </p>
        </div>

        {/* Pulsing status badge */}
        <div className="shrink-0">
          {isUp && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-400">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
              </span>
              UP
            </span>
          )}
          {isDown && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-rose-400">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-rose-500" />
              </span>
              DOWN
            </span>
          )}
          {isPaused && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-700 bg-zinc-800/80 px-2.5 py-0.5 font-mono text-[11px] font-medium text-zinc-400">
              <span className="h-1.5 w-1.5 rounded-full bg-zinc-500" />
              PAUSED
            </span>
          )}
          {!isUp && !isDown && !isPaused && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-700 bg-zinc-800/80 px-2.5 py-0.5 font-mono text-[11px] font-medium text-zinc-400">
              <span className="h-1.5 w-1.5 rounded-full bg-zinc-400" />
              INIT
            </span>
          )}
        </div>
      </div>

      {/* Metrics row */}
      <div className="mt-4 grid grid-cols-2 gap-3 rounded-lg border border-zinc-800/70 bg-zinc-950/60 px-3 py-2.5">
        <div>
          <p className="text-[11px] text-zinc-500">Última latencia</p>
          <p className={`mt-0.5 font-mono text-base font-semibold tabular-nums ${latencyColor}`}>
            {monitor.last_latency_ms !== null ? `${monitor.last_latency_ms} ms` : '—'}
          </p>
        </div>
        <div>
          <p className="text-[11px] text-zinc-500">Uptime 24h</p>
          <p
            className={`mt-0.5 font-mono text-base font-semibold tabular-nums ${
              monitor.last_checked_at ? getUptimeColorClass(monitor.uptime_24h) : 'text-zinc-500'
            }`}
          >
            {monitor.last_checked_at ? `${monitor.uptime_24h.toFixed(2)}%` : '—'}
          </p>
        </div>
      </div>

      {/* Footer: Interval + Quick Actions */}
      <div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-zinc-500">
        <div className="flex items-center gap-2 truncate">
          <span className="inline-flex items-center gap-1 font-mono">
            <Clock className="h-3 w-3" />
            {monitor.interval_seconds}s
          </span>
          <span>·</span>
          <span className="truncate">{formatRelativeTime(monitor.last_checked_at)}</span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={isBusy}
            onClick={(e) => {
              e.stopPropagation()
              onToggleActive(monitor)
            }}
            title={monitor.is_active ? 'Pausar monitor' : 'Reactivar monitor'}
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-zinc-800 bg-zinc-950/80 text-zinc-400 transition hover:border-zinc-700 hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {monitor.is_active ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 text-emerald-400" />}
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={(e) => {
              e.stopPropagation()
              onDelete(monitor)
            }}
            title="Eliminar monitor"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-zinc-800 bg-zinc-950/80 text-zinc-400 transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  )
}
