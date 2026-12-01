import { isAxiosError } from 'axios'
import { http } from './api'

export interface LoginDevice {
  id: string
  name: string
  addressHint: string
  current: boolean
  signedInAt: string
  lastActiveAt: string
  expiresAt: string
}
export interface SecurityEvent {
  id: number
  kind: string
  title: string
  body: string
  deviceName: string
  addressHint: string
  alert: boolean
  read: boolean
  createdAt: string
}
export interface SecurityEventPage {
  items: SecurityEvent[]
  nextCursor?: number
}
export interface SecuritySummary {
  unreadCount: number
  latestId?: number
  alerts: SecurityEvent[]
}

// 安全接口共用 CSRF 与错误处理；任何设备撤销响应为 401 时，立即卸载旧的私密页面。
async function authenticated<T>(request: Promise<{ data: T }>): Promise<T> {
  try {
    return (await request).data
  } catch (cause) {
    if (isAxiosError(cause) && cause.response?.status === 401)
      window.dispatchEvent(new Event('between:session-expired'))
    throw cause
  }
}
export const accountDevices = {
  list: () => authenticated(http.get<LoginDevice[]>('/auth/devices')),
  revoke: (id: string) =>
    authenticated(http.delete<{ current: boolean }>('/auth/devices/' + encodeURIComponent(id))),
  logoutOthers: () =>
    authenticated(http.post<{ revokedCount: number }>('/auth/devices/logout-others')),
  events: (cursor?: number) =>
    authenticated(http.get<SecurityEventPage>('/auth/security/events', { params: { cursor } })),
  summary: () => authenticated(http.get<SecuritySummary>('/auth/security/summary')),
  read: (throughId: number) =>
    authenticated(http.put<SecuritySummary>('/auth/security/events/read', { throughId })),
}

export function securityDate(input: string): string {
  const date = new Date(input)
  return Number.isNaN(date.getTime())
    ? '时间暂不可用'
    : date.toLocaleString('zh-CN', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Shanghai',
        hour12: false,
      })
}
