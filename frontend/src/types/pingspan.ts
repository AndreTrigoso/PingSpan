export type MonitorType = 'http' | 'tcp' | 'dns'
export type MonitorStatus = 'UP' | 'DOWN' | 'UNKNOWN'
export type TimeRange = '1h' | '24h' | '7d'
export type WSConnectionStatus = 'Live' | 'Reconnecting'

export interface Monitor {
  id: number
  name: string
  type: MonitorType
  target: string
  interval_seconds: number
  timeout_ms: number
  is_active: boolean
  current_status: MonitorStatus
  consecutive_failures: number
  created_at: string
}

export interface MonitorWithStats extends Monitor {
  last_latency_ms: number | null
  last_checked_at: string | null
  uptime_24h: number
}

export interface MonitorPayload {
  name: string
  type: MonitorType
  target: string
  interval_seconds: number
  timeout_ms: number
  is_active?: boolean
}

export interface CheckResult {
  id: number
  monitor_id: number
  status: 'UP' | 'DOWN'
  latency_ms: number
  status_code: number
  error_message: string
  checked_at: string
}

export interface MonitorStats {
  monitor_id: number
  range: TimeRange
  uptime_percent: number
  avg_latency_ms: number
  p95_latency_ms: number
  min_latency_ms: number
  max_latency_ms: number
  total_checks: number
}

export interface Incident {
  id: number
  monitor_id: number
  monitor_name: string
  monitor_target: string
  started_at: string
  resolved_at: string | null
  error_message: string
}

export interface WSCheckEvent {
  type: 'check_result'
  monitor_id: number
  monitor_name: string
  monitor_type: MonitorType
  monitor_target: string
  status: 'UP' | 'DOWN'
  latency_ms: number
  status_code: number
  error?: string
  checked_at: string
}
