import { useEffect, useState } from 'react'
import { Globe, Network, Plus, Server, X } from 'lucide-react'
import type { MonitorPayload, MonitorType } from '../types/pingspan'

interface CreateMonitorModalProps {
  isOpen: boolean
  onClose: () => void
  onSubmit: (payload: MonitorPayload) => Promise<void>
}

const TARGET_HINTS: Record<MonitorType, { placeholder: string; helper: string }> = {
  http: {
    placeholder: 'https://api.ejemplo.com/health',
    helper: 'URL completa incluyendo http:// o https://',
  },
  tcp: {
    placeholder: '1.1.1.1:53',
    helper: 'Host o IP junto con el puerto (host:puerto)',
  },
  dns: {
    placeholder: 'ulima.edu.pe',
    helper: 'Nombre de dominio a resolver (sin protocolo)',
  },
}

const MONITOR_TYPES: Array<{ value: MonitorType; label: string }> = [
  { value: 'http', label: 'HTTP' },
  { value: 'tcp', label: 'TCP' },
  { value: 'dns', label: 'DNS' },
]

export function CreateMonitorModal({ isOpen, onClose, onSubmit }: CreateMonitorModalProps) {
  const [name, setName] = useState('')
  const [type, setType] = useState<MonitorType>('http')
  const [target, setTarget] = useState('')
  const [intervalSeconds, setIntervalSeconds] = useState('15')
  const [timeoutMs, setTimeoutMs] = useState('5000')
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, isSubmitting, onClose])

  if (!isOpen) return null

  const hint = TARGET_HINTS[type]

  const resetAndClose = () => {
    setName('')
    setType('http')
    setTarget('')
    setIntervalSeconds('15')
    setTimeoutMs('5000')
    setError(null)
    onClose()
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    const trimmedName = name.trim()
    const trimmedTarget = target.trim()
    const parsedInterval = Number.parseInt(intervalSeconds, 10)
    const parsedTimeout = Number.parseInt(timeoutMs, 10)

    if (!trimmedName) {
      setError('Ingresa un nombre para el monitor.')
      return
    }
    if (!trimmedTarget) {
      setError('Ingresa el target del monitor.')
      return
    }
    if (Number.isNaN(parsedInterval) || parsedInterval < 5) {
      setError('El intervalo debe ser de al menos 5 segundos.')
      return
    }
    if (Number.isNaN(parsedTimeout) || parsedTimeout < 500) {
      setError('El timeout debe ser de al menos 500 ms.')
      return
    }

    setIsSubmitting(true)
    try {
      await onSubmit({
        name: trimmedName,
        type,
        target: trimmedTarget,
        interval_seconds: parsedInterval,
        timeout_ms: parsedTimeout,
        is_active: true,
      })
      resetAndClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear el monitor.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={() => {
        if (!isSubmitting) resetAndClose()
      }}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
          <div>
            <h2 className="text-base font-semibold text-zinc-100">Nuevo Monitor</h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Se añadirá en vivo al scheduler sin reiniciar el backend.
            </p>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={resetAndClose}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          {/* Nombre */}
          <div>
            <label htmlFor="monitor-name" className="block text-xs font-medium text-zinc-300">
              Nombre
            </label>
            <input
              id="monitor-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. API Producción"
              autoFocus
              className="mt-1.5 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-600 transition outline-none focus:border-emerald-500/70 focus:ring-1 focus:ring-emerald-500/30"
            />
          </div>

          {/* Tipo */}
          <div>
            <span className="block text-xs font-medium text-zinc-300">Tipo de chequeo</span>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              {MONITOR_TYPES.map((item) => {
                const active = type === item.value
                return (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setType(item.value)}
                    className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3 py-2 font-mono text-xs font-semibold transition ${
                      active
                        ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                        : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                    }`}
                  >
                    {item.value === 'http' && <Globe className="h-3.5 w-3.5" />}
                    {item.value === 'tcp' && <Server className="h-3.5 w-3.5" />}
                    {item.value === 'dns' && <Network className="h-3.5 w-3.5" />}
                    {item.label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Target */}
          <div>
            <label htmlFor="monitor-target" className="block text-xs font-medium text-zinc-300">
              Target
            </label>
            <input
              id="monitor-target"
              type="text"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder={hint.placeholder}
              className="mt-1.5 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-sm text-zinc-100 placeholder-zinc-600 transition outline-none focus:border-emerald-500/70 focus:ring-1 focus:ring-emerald-500/30"
            />
            <p className="mt-1 text-[11px] text-zinc-500">{hint.helper}</p>
          </div>

          {/* Interval & Timeout */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="monitor-interval" className="block text-xs font-medium text-zinc-300">
                Intervalo (seg)
              </label>
              <input
                id="monitor-interval"
                type="number"
                min={5}
                step={1}
                value={intervalSeconds}
                onChange={(e) => setIntervalSeconds(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-sm text-zinc-100 transition outline-none focus:border-emerald-500/70 focus:ring-1 focus:ring-emerald-500/30"
              />
            </div>
            <div>
              <label htmlFor="monitor-timeout" className="block text-xs font-medium text-zinc-300">
                Timeout (ms)
              </label>
              <input
                id="monitor-timeout"
                type="number"
                min={500}
                step={500}
                value={timeoutMs}
                onChange={(e) => setTimeoutMs(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-sm text-zinc-100 transition outline-none focus:border-emerald-500/70 focus:ring-1 focus:ring-emerald-500/30"
              />
            </div>
          </div>

          {/* Footer actions */}
          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={resetAndClose}
              className="cursor-pointer rounded-lg border border-zinc-800 bg-zinc-950 px-4 py-2 text-xs font-medium text-zinc-300 transition hover:bg-zinc-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
              {isSubmitting ? 'Creando...' : 'Crear Monitor'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
