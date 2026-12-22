import { useEffect, useRef, useState } from 'react'
import type { WSCheckEvent, WSConnectionStatus } from '../types/pingspan'

const WS_URL = (import.meta.env.VITE_WS_URL as string | undefined) ?? 'ws://localhost:8080/ws'

interface UsePingSpanWSOptions {
  onEvent: (event: WSCheckEvent) => void
  onReconnect?: () => void
}

export function usePingSpanWS({ onEvent, onReconnect }: UsePingSpanWSOptions): {
  status: WSConnectionStatus
} {
  const [status, setStatus] = useState<WSConnectionStatus>('Reconnecting')

  const onEventRef = useRef(onEvent)
  const onReconnectRef = useRef(onReconnect)
  const hasConnectedOnceRef = useRef(false)

  useEffect(() => {
    onEventRef.current = onEvent
  }, [onEvent])

  useEffect(() => {
    onReconnectRef.current = onReconnect
  }, [onReconnect])

  useEffect(() => {
    let active = true
    let socket: WebSocket | null = null
    let reconnectTimer: number | null = null
    let attempt = 0

    const scheduleReconnect = () => {
      if (!active) return
      setStatus('Reconnecting')
      const delayMs = Math.min(1000 * 2 ** attempt, 10_000)
      attempt += 1
      reconnectTimer = window.setTimeout(connect, delayMs)
    }

    const connect = () => {
      if (!active) return

      try {
        socket = new WebSocket(WS_URL)
      } catch {
        scheduleReconnect()
        return
      }

      socket.onopen = () => {
        if (!active) {
          socket?.close()
          return
        }
        attempt = 0
        setStatus('Live')
        if (hasConnectedOnceRef.current) {
          onReconnectRef.current?.()
        }
        hasConnectedOnceRef.current = true
      }

      socket.onmessage = (msg) => {
        if (!active) return
        try {
          const parsed = JSON.parse(msg.data as string) as WSCheckEvent
          if (parsed && parsed.type === 'check_result') {
            onEventRef.current(parsed)
          }
        } catch {
          // Ignore malformed payloads
        }
      }

      socket.onerror = () => {
        socket?.close()
      }

      socket.onclose = () => {
        if (!active) return
        scheduleReconnect()
      }
    }

    connect()

    return () => {
      active = false
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer)
      }
      if (socket) {
        socket.onopen = null
        socket.onmessage = null
        socket.onerror = null
        socket.onclose = null
        socket.close()
      }
    }
  }, [])

  return { status }
}
