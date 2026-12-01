import { http } from './api'
import type { OperationFault, OperationPage, OperationsOverview } from './site-operations'

export interface AdminOverview {
  accounts: number
  circles: number
  activeCircles: number
  archivedCircles: number
  pendingRequests: number
  publishedAnnouncements: number
  draftAnnouncements: number
  withdrawnAnnouncements: number
  measuredAt: string
}
export interface AdminAudit {
  id: number
  actorId: number
  actorName?: string | null
  announcementId?: number | null
  targetId?: string | null
  action: string
  createdAt: string
}
export interface AdminPublication extends Omit<AdminAudit, 'targetId'> {
  title?: string | null
  currentStatus?: string | null
  occurredOn?: string | null
  historical: boolean
}
export const adminDashboard = {
  overview: () => http.get<AdminOverview>('/admin/dashboard').then((r) => r.data),
  storage: () =>
    http.get<OperationsOverview['storage']>('/admin/dashboard/storage').then((r) => r.data),
  errors: (cursor?: number, category = '') =>
    http
      .get<OperationPage<OperationFault>>('/admin/dashboard/errors', {
        params: { cursor, category },
      })
      .then((r) => r.data),
  publications: (cursor?: number, action = '') =>
    http
      .get<OperationPage<AdminPublication>>('/admin/dashboard/publications', {
        params: { cursor, action },
      })
      .then((r) => r.data),
  audits: (cursor?: number, action = '') =>
    http
      .get<OperationPage<AdminAudit>>('/admin/dashboard/audits', { params: { cursor, action } })
      .then((r) => r.data),
}

export function adminTime(input?: string | null): string {
  if (!input) return '暂无时间'
  const date = new Date(input)
  return Number.isNaN(date.getTime())
    ? '时间不可用'
    : date.toLocaleString('zh-CN', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      })
}
