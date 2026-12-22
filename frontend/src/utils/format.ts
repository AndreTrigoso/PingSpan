import type { TimeRange } from '../types/pingspan'

export const HIGH_LATENCY_MS = 300
export const CRITICAL_LATENCY_MS = 800

export function formatChartTime(iso: string, range: TimeRange): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''

  if (range === '7d') {
    return date.toLocaleDateString('es-PE', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  return date.toLocaleTimeString('es-PE', {
    hour: '2-digit',
    minute: '2-digit',
    second: range === '1h' ? '2-digit' : undefined,
  })
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('es-PE', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

export function formatRelativeTime(iso: string | null): string {
  if (!iso) return 'Sin chequeos'
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000))
  if (diffSec < 5) return 'hace un momento'
  if (diffSec < 60) return `hace ${diffSec}s`
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `hace ${diffMin}m`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `hace ${diffHr}h`
  return `hace ${Math.floor(diffHr / 24)}d`
}

export function formatDuration(startIso: string, endIso: string | null): string {
  const start = new Date(startIso).getTime()
  const end = endIso ? new Date(endIso).getTime() : Date.now()
  const totalSeconds = Math.max(0, Math.floor((end - start) / 1000))

  const days = Math.floor(totalSeconds / 86400)
  const hours = Math.floor((totalSeconds % 86400) / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60

  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${minutes}m`
  if (minutes > 0) return `${minutes}m ${seconds}s`
  return `${seconds}s`
}

export function getLatencyColorClass(latencyMs: number | null, status?: string): string {
  if (status === 'DOWN') return 'text-rose-400'
  if (latencyMs === null) return 'text-zinc-500'
  if (latencyMs >= CRITICAL_LATENCY_MS) return 'text-rose-400'
  if (latencyMs >= HIGH_LATENCY_MS) return 'text-amber-400'
  return 'text-emerald-400'
}

export function getUptimeColorClass(uptime: number): string {
  if (uptime >= 99) return 'text-emerald-400'
  if (uptime >= 95) return 'text-amber-400'
  return 'text-rose-400'
}

export function rangeToMs(range: TimeRange): number {
  switch (range) {
    case '1h':
      return 60 * 60 * 1000
    case '24h':
      return 24 * 60 * 60 * 1000
    case '7d':
      return 7 * 24 * 60 * 60 * 1000
  }
}
