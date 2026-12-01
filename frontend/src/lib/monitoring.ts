import { http } from './api'

export interface MonitoringRate {
  total: number
  failed: number
  failureRate?: number | null
}
export interface MonitoringLatency {
  total: number
  failed: number
  averageMillis?: number | null
  p95UpperBoundMillis?: number | null
  maxMillis?: number | null
}
export interface MonitoringOverview {
  windowSeconds: number
  bucketSeconds: number
  since: string
  measuredAt: string
  api: MonitoringLatency
  routes: { method: string; route: string; latency: MonitoringLatency }[]
  imageUploads: MonitoringRate
  mail: MonitoringRate
  logins: MonitoringRate
  resources: MonitoringRate
  resourceKinds: { kind: string; rate: MonitoringRate }[]
  pool: {
    available: boolean
    active?: number
    idle?: number
    total?: number
    max?: number
    pending?: number
    usage?: number
  }
}
export const monitoring = {
  overview: (signal?: AbortSignal) =>
    http.get<MonitoringOverview>('/admin/operations/monitoring', { signal }).then((r) => r.data),
}
export function monitoringPercent(value?: number | null): string {
  return value == null || !Number.isFinite(value)
    ? '暂无样本'
    : `${(value * 100).toLocaleString('zh-CN', { maximumFractionDigits: 1 })}%`
}
export function monitoringMillis(value?: number | null): string {
  return value == null || !Number.isFinite(value)
    ? '暂无样本'
    : `${value.toLocaleString('zh-CN', { maximumFractionDigits: 1 })} ms`
}
