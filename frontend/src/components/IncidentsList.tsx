import { AlertTriangle, CheckCircle2, Clock } from 'lucide-react'
import type { Incident } from '../types/pingspan'
import { formatDateTime, formatDuration } from '../utils/format'

interface IncidentsListProps {
  incidents: Incident[]
  isLoading: boolean
}

export function IncidentsList({ incidents, isLoading }: IncidentsListProps) {
  const activeCount = incidents.filter((inc) => inc.resolved_at === null).length

  return (
    <section className="rounded-xl border border-zinc-800/80 bg-zinc-900/55 p-5 sm:p-6">
      <div className="flex items-center justify-between gap-3 border-b border-zinc-800/80 pb-4">
        <div className="flex items-center gap-2.5">
          <AlertTriangle
            className={`h-4 w-4 ${activeCount > 0 ? 'text-rose-400' : 'text-zinc-400'}`}
          />
          <h2 className="text-base font-semibold text-zinc-100">Incidentes Recientes</h2>
        </div>

        {activeCount > 0 ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/15 px-2.5 py-0.5 font-mono text-xs font-semibold text-rose-300">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-400" />
            {activeCount} en curso
          </span>
        ) : (
          <span className="rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-xs font-medium text-emerald-400">
            Sin alertas activas
          </span>
        )}
      </div>

      {isLoading && incidents.length === 0 ? (
        <div className="py-10 text-center text-xs text-zinc-500">Cargando incidentes...</div>
      ) : incidents.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-10 text-center">
          <CheckCircle2 className="h-8 w-8 text-emerald-500/60" />
          <p className="mt-2.5 text-sm font-medium text-zinc-300">Sin incidentes recientes</p>
          <p className="mt-1 text-xs text-zinc-500">
            Los incidentes se abren automáticamente tras 2 fallos consecutivos de un monitor.
          </p>
        </div>
      ) : (
        <div className="mt-4 divide-y divide-zinc-800/70">
          {incidents.map((incident) => {
            const isOngoing = incident.resolved_at === null
            const duration = formatDuration(incident.started_at, incident.resolved_at)

            return (
              <div
                key={incident.id}
                className="flex flex-col justify-between gap-3 py-3.5 first:pt-1 last:pb-0 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-zinc-100">
                      {incident.monitor_name}
                    </span>
                    <span className="truncate font-mono text-xs text-zinc-400">
                      {incident.monitor_target}
                    </span>
                  </div>

                  <p className="mt-1 break-all font-mono text-xs text-rose-300/90">
                    {incident.error_message || 'El monitor dejó de responder'}
                  </p>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-3 sm:flex-col sm:items-end sm:gap-1.5">
                  {isOngoing ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/35 bg-rose-500/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-rose-300">
                      <span className="h-1.5 w-1.5 animate-ping rounded-full bg-rose-400" />
                      En curso · {duration}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[11px] font-medium text-emerald-400">
                      <CheckCircle2 className="h-3 w-3" />
                      Resuelto · {duration}
                    </span>
                  )}

                  <span className="inline-flex items-center gap-1 font-mono text-[11px] text-zinc-500">
                    <Clock className="h-3 w-3" />
                    Inicio: {formatDateTime(incident.started_at)}
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
