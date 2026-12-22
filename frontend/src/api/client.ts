import type {
  CheckResult,
  Incident,
  Monitor,
  MonitorPayload,
  MonitorStats,
  MonitorWithStats,
  TimeRange,
} from '../types/pingspan'

const API_BASE_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:8080'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  })

  if (!response.ok) {
    let message = `HTTP ${response.status}`
    try {
      const body = (await response.json()) as { error?: string }
      if (body.error) {
        message = body.error
      }
    } catch {
      // Ignore non-JSON error bodies
    }
    throw new Error(message)
  }

  if (response.status === 204) {
    return undefined as T
  }

  return (await response.json()) as T
}

export function getMonitors(): Promise<MonitorWithStats[]> {
  return request<MonitorWithStats[]>('/api/monitors')
}

export function createMonitor(data: MonitorPayload): Promise<Monitor> {
  return request<Monitor>('/api/monitors', {
    method: 'POST',
    body: JSON.stringify(data),
  })
}

export function updateMonitor(id: number, data: MonitorPayload): Promise<Monitor> {
  return request<Monitor>(`/api/monitors/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  })
}

export function deleteMonitor(id: number): Promise<void> {
  return request<void>(`/api/monitors/${id}`, {
    method: 'DELETE',
  })
}

export function getMonitorChecks(id: number, range: TimeRange = '1h'): Promise<CheckResult[]> {
  return request<CheckResult[]>(`/api/monitors/${id}/checks?range=${encodeURIComponent(range)}`)
}

export function getMonitorStats(id: number, range: TimeRange = '24h'): Promise<MonitorStats> {
  return request<MonitorStats>(`/api/monitors/${id}/stats?range=${encodeURIComponent(range)}`)
}

export function getIncidents(limit = 50): Promise<Incident[]> {
  return request<Incident[]>(`/api/incidents?limit=${limit}`)
}
