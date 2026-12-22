import { Activity, CheckCircle2, Gauge, Timer, TrendingUp } from 'lucide-react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type {
  CheckResult,
  MonitorStats,
  MonitorWithStats,
  TimeRange,
} from '../types/pingspan'
import {
  formatChartTime,
  formatDateTime,
  getLatencyColorClass,
  getUptimeColorClass,
  HIGH_LATENCY_MS,
} from '../utils/format'

interface MonitorDetailPanelProps {
  monitor: MonitorWithStats | null
  range: TimeRange
  checks: CheckResult[]
  stats: MonitorStats | null
  isLoading: boolean
  onRangeChange: (range: TimeRange) => void
}

interface ChartPoint {
  timeLabel: string
  checkedAt: string
  latencyMs: number
  status: 'UP' | 'DOWN'
  statusCode: number
  errorMessage: string
}

interface LatencyTooltipProps {
  active?: boolean
  payload?: Array<{ payload: ChartPoint }>
}

const RANGES: TimeRange[] = ['1h', '24h', '7d']

function LatencyTooltip({ active, payload }: LatencyTooltipProps) {
  if (!active || !payload || payload.length === 0) return null
  const point = payload[0].payload

  return (
    <div className="rounded-lg border border-zinc-700/80 bg-zinc-950/95 px-3 py-2.5 text-xs shadow-xl backdrop-blur">
      <div className="flex items-center justify-between gap-4">
        <span className="font-mono text-zinc-400">{formatDateTime(point.checkedAt)}</span>
        <span
          className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
            point.status === 'UP'
              ? 'bg-emerald-500/15 text-emerald-400'
              : 'bg-rose-500/15 text-rose-400'
          }`}
        >
          {point.status}
        </span>
      </div>
      <div className="mt-1.5 flex items-baseline gap-2">
        <span
          className={`font-mono text-base font-bold tabular-nums ${getLatencyColorClass(
            point.latencyMs,
            point.status,
          )}`}
        >
          {point.latencyMs} ms
        </span>
        {point.statusCode > 0 && (
          <span className="font-mono text-[11px] text-zinc-400">HTTP {point.statusCode}</span>
        )}
      </div>
      {point.errorMessage && (
        <p className="mt-1 max-w-xs truncate font-mono text-[11px] text-rose-400">
          {point.errorMessage}
        </p>
      )}
    </div>
  )
}

export function MonitorDetailPanel({
  monitor,
  range,
  checks,
  stats,
  isLoading,
  onRangeChange,
}: MonitorDetailPanelProps) {
  if (!monitor) {
    return (
      <section className="rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-8 text-center">
        <Activity className="mx-auto h-8 w-8 text-zinc-600" />
        <p className="mt-3 text-sm font-medium text-zinc-300">Selecciona un monitor</p>
        <p className="mt-1 text-xs text-zinc-500">
          Haz clic en cualquiera de las tarjetas para inspeccionar su historial de latencia y KPIs.
        </p>
      </section>
    )
  }

  const chartData: ChartPoint[] = checks.map((c) => ({
    timeLabel: formatChartTime(c.checked_at, range),
    checkedAt: c.checked_at,
    latencyMs: c.latency_ms,
    status: c.status,
    statusCode: c.status_code,
    errorMessage: c.error_message,
  }))

  const avgLatency = stats ? Math.round(stats.avg_latency_ms) : 0
  const p95Latency = stats ? Math.round(stats.p95_latency_ms) : 0
  const hasStats = stats !== null && stats.total_checks > 0

  return (
    <section className="rounded-xl border border-zinc-800/80 bg-zinc-900/55 p-5 sm:p-6">
      {/* Header row */}
      <div className="flex flex-col justify-between gap-4 border-b border-zinc-800/80 pb-4 sm:flex-row sm:items-center">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-base font-semibold text-zinc-100 sm:text-lg">{monitor.name}</h2>
            <span className="rounded border border-zinc-700 bg-zinc-800/90 px-2 py-0.5 font-mono text-[11px] font-medium text-zinc-300 uppercase">
              {monitor.type}
            </span>
            <span
              className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold ${
                !monitor.is_active
                  ? 'bg-zinc-800 text-zinc-400'
                  : monitor.current_status === 'UP'
                    ? 'bg-emerald-500/15 text-emerald-400'
                    : monitor.current_status === 'DOWN'
                      ? 'bg-rose-500/15 text-rose-400'
                      : 'bg-zinc-800 text-zinc-400'
              }`}
            >
              {!monitor.is_active ? 'PAUSED' : monitor.current_status}
            </span>
          </div>
          <p className="mt-1 truncate font-mono text-xs text-zinc-400">
            {monitor.target} · intervalo {monitor.interval_seconds}s · timeout {monitor.timeout_ms}ms
          </p>
        </div>

        {/* Range selector */}
        <div className="inline-flex self-start rounded-lg border border-zinc-800 bg-zinc-950 p-1 sm:self-auto">
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => onRangeChange(r)}
              className={`cursor-pointer rounded-md px-3 py-1 font-mono text-xs font-medium transition ${
                range === r
                  ? 'bg-zinc-800 text-emerald-400 shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {/* Uptime % */}
        <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/70 p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Uptime ({range})</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500/80" />
          </div>
          <p
            className={`mt-2 font-mono text-2xl font-bold tabular-nums ${
              hasStats ? getUptimeColorClass(stats.uptime_percent) : 'text-zinc-500'
            }`}
          >
            {hasStats ? `${stats.uptime_percent.toFixed(2)}%` : '—'}
          </p>
          <p className="mt-1 text-[11px] text-zinc-500">Disponibilidad en el periodo</p>
        </div>

        {/* Avg Latency */}
        <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/70 p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Latencia Promedio</span>
            <Gauge className="h-4 w-4 text-sky-400/80" />
          </div>
          <p
            className={`mt-2 font-mono text-2xl font-bold tabular-nums ${
              hasStats ? getLatencyColorClass(avgLatency) : 'text-zinc-500'
            }`}
          >
            {hasStats ? `${avgLatency} ms` : '—'}
          </p>
          <p className="mt-1 font-mono text-[11px] text-zinc-500 tabular-nums">
            {hasStats ? `Min ${stats.min_latency_ms}ms · Max ${stats.max_latency_ms}ms` : 'Sin datos aún'}
          </p>
        </div>

        {/* p95 Latency */}
        <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/70 p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Latencia p95</span>
            <TrendingUp className="h-4 w-4 text-amber-400/80" />
          </div>
          <p
            className={`mt-2 font-mono text-2xl font-bold tabular-nums ${
              hasStats ? getLatencyColorClass(p95Latency) : 'text-zinc-500'
            }`}
          >
            {hasStats ? `${p95Latency} ms` : '—'}
          </p>
          <p className="mt-1 text-[11px] text-zinc-500">
            {hasStats && p95Latency >= HIGH_LATENCY_MS
              ? 'Percentil 95 elevado'
              : '95% de respuestas bajo este valor'}
          </p>
        </div>

        {/* Total Checks */}
        <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/70 p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Total de Checks</span>
            <Timer className="h-4 w-4 text-violet-400/80" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-zinc-100 tabular-nums">
            {stats ? stats.total_checks.toLocaleString('es-PE') : '—'}
          </p>
          <p className="mt-1 text-[11px] text-zinc-500">Sondas registradas en {range}</p>
        </div>
      </div>

      {/* Latency AreaChart */}
      <div className="mt-5 rounded-lg border border-zinc-800/80 bg-zinc-950/70 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">
            Evolución de Latencia (ms)
          </h3>
          <div className="flex items-center gap-3 text-[11px] text-zinc-500">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              Latencia (ms)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-amber-400" />
              Alta (&ge;{HIGH_LATENCY_MS}ms)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-rose-500" />
              DOWN
            </span>
          </div>
        </div>

        <div className="h-72 w-full">
          {isLoading && chartData.length === 0 ? (
            <div className="flex h-full items-center justify-center text-xs text-zinc-500">
              Cargando historial de chequeos...
            </div>
          ) : chartData.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <p className="text-sm text-zinc-400">Aún no hay chequeos en el rango {range}</p>
              <p className="mt-1 text-xs text-zinc-500">
                La gráfica se actualizará automáticamente en cuanto llegue el próximo evento.
              </p>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 10, right: 12, left: -8, bottom: 0 }}>
                <defs>
                  <linearGradient id="latencyGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                <XAxis
                  dataKey="timeLabel"
                  stroke="#71717a"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  minTickGap={32}
                />
                <YAxis
                  stroke="#71717a"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v: number) => `${v}ms`}
                />
                <Tooltip content={<LatencyTooltip />} />
                <Area
                  type="monotone"
                  dataKey="latencyMs"
                  stroke="#10b981"
                  strokeWidth={2}
                  fill="url(#latencyGradient)"
                  isAnimationActive={false}
                  dot={(props) => {
                    const { cx, cy, payload } = props as {
                      cx?: number
                      cy?: number
                      payload?: ChartPoint
                    }
                    if (cx === undefined || cy === undefined || !payload) return <g key={`empty-${cx}-${cy}`} />
                    if (payload.status === 'DOWN') {
                      return (
                        <circle
                          key={`dot-${payload.checkedAt}-${cx}`}
                          cx={cx}
                          cy={cy}
                          r={4}
                          fill="#f43f5e"
                          stroke="#09090b"
                          strokeWidth={1.5}
                        />
                      )
                    }
                    if (payload.latencyMs >= HIGH_LATENCY_MS) {
                      return (
                        <circle
                          key={`dot-${payload.checkedAt}-${cx}`}
                          cx={cx}
                          cy={cy}
                          r={3}
                          fill="#f59e0b"
                          stroke="#09090b"
                          strokeWidth={1}
                        />
                      )
                    }
                    return <g key={`noop-${payload.checkedAt}-${cx}`} />
                  }}
                  activeDot={{
                    r: 5,
                    fill: '#10b981',
                    stroke: '#09090b',
                    strokeWidth: 2,
                  }}
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </section>
  )
}
