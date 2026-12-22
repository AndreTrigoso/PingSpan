import { Activity, Plus, Radio } from 'lucide-react'
import type { WSConnectionStatus } from '../types/pingspan'

interface HeaderProps {
  wsStatus: WSConnectionStatus
  onlineCount: number
  totalCount: number
  onOpenCreateModal: () => void
}

export function Header({ wsStatus, onlineCount, totalCount, onOpenCreateModal }: HeaderProps) {
  const isLive = wsStatus === 'Live'
  const allOnline = totalCount > 0 && onlineCount === totalCount
  const hasDown = totalCount > 0 && onlineCount < totalCount

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 shadow-sm shadow-emerald-950/40">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-semibold tracking-tight text-zinc-100">PingSpan</h1>
              <span className="hidden rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] font-medium tracking-wider text-zinc-400 uppercase sm:inline-block">
                Observability
              </span>
            </div>
            <p className="hidden text-xs text-zinc-500 sm:block">
              Monitoreo distribuido HTTP · TCP · DNS en tiempo real
            </p>
          </div>
        </div>

        {/* Status pills & Action */}
        <div className="flex items-center gap-2.5 sm:gap-3">
          {/* WebSocket Live badge */}
          <div
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${
              isLive
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
            }`}
            title={isLive ? 'Conectado al stream en tiempo real' : 'Reconectando al servidor WebSocket'}
          >
            <span className="relative flex h-2 w-2">
              <span
                className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${
                  isLive ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
              />
              <span
                className={`relative inline-flex h-2 w-2 rounded-full ${
                  isLive ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
              />
            </span>
            <span>{wsStatus}</span>
          </div>

          {/* Global Online Summary */}
          <div
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-xs font-medium tabular-nums ${
              allOnline
                ? 'border-zinc-800 bg-zinc-900/90 text-emerald-400'
                : hasDown
                  ? 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                  : 'border-zinc-800 bg-zinc-900/90 text-zinc-400'
            }`}
          >
            <Radio className="h-3.5 w-3.5" />
            <span>
              {onlineCount}/{totalCount} Online
            </span>
          </div>

          {/* Create Monitor Button */}
          <button
            type="button"
            onClick={onOpenCreateModal}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 shadow-sm shadow-emerald-950/50 transition hover:bg-emerald-400 active:scale-[0.98] sm:text-sm"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
            <span>Nuevo Monitor</span>
          </button>
        </div>
      </div>
    </header>
  )
}
