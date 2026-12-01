import { http } from './api'

export type MaintenanceMode = 'READ_ONLY' | 'PAUSE_UPLOADS' | 'UNAVAILABLE'
export interface Maintenance {
  enabled: boolean
  mode: MaintenanceMode
  message: string
  retentionDays: number
  revision: number
  updatedAt: string
}
export interface OperationBackup {
  id: string
  status: string
  verification: string
  bytes: number
  tableCount: number
  rowCount: number
  fileCount: number
  createdAt: string
  completedAt?: string
  expiresAt: string
  verifiedAt?: string
  result: string
}
export interface OperationDrill {
  id: string
  backupId: string
  status: string
  tableCount: number
  rowCount: number
  fileCount: number
  createdAt: string
  completedAt?: string
  expiresAt: string
  result: string
}
export interface OperationFault {
  id: number
  category: string
  code: string
  route: string
  requestId: string
  createdAt: string
}
export interface OperationAudit {
  id: number
  actorId: number
  announcementId?: number
  targetId?: string
  action: string
  createdAt: string
}
export interface OperationPage<T> {
  items: T[]
  nextCursor?: number | null
}
export interface OperationsOverview {
  storage: {
    imageBytes: number
    imageCount: number
    attachmentBytes: number
    attachmentCount: number
    otherBytes: number
    usedBytes: number
    remainingBytes: number
    capacityBytes: number
    capacitySource: string
    measuredAt: string
  }
  maintenance: Maintenance
  backups: OperationBackup[]
  drills: OperationDrill[]
  faults: { api: number; upload: number; mail: number; since: string }
  busy: boolean
}
export const maintenanceModes: Record<MaintenanceMode, string> = {
  READ_ONLY: '只读浏览，暂停写入',
  PAUSE_UPLOADS: '仅暂停图片和附件上传',
  UNAVAILABLE: '暂停普通访问和写入',
}
export const operationStates: Record<string, string> = {
  QUEUED: '排队中',
  RUNNING: '执行中',
  VERIFYING: '校验中',
  SUCCEEDED: '已完成',
  FAILED: '失败',
  EXPIRED: '已到期清理',
  PENDING: '待校验',
  PASSED: '校验通过',
}
export const auditActions: Record<string, string> = {
  ANNOUNCEMENT_CREATE: '创建公告草稿',
  ANNOUNCEMENT_EDIT: '修改公告',
  ANNOUNCEMENT_PUBLISH: '发布公告',
  ANNOUNCEMENT_WITHDRAW: '撤回公告',
  ANNOUNCEMENT_DELETE_DRAFT: '删除公告草稿',
  ANNOUNCEMENT_HISTORY_IMPORT: '补录历史公告',
  MAIL_ENABLE: '开启邮件服务',
  MAIL_DISABLE: '关闭邮件服务',
  FEEDBACK_REPLY: '管理员回复反馈',
  FEEDBACK_STATUS: '更新反馈处理状态',
  OPERATIONS_MAINTENANCE: '更新维护配置与保留期限',
  OPERATIONS_BACKUP: '创建完整备份',
  OPERATIONS_VERIFY: '校验备份',
  OPERATIONS_RESTORE_DRILL: '发起隔离恢复演练',
}
export function operationBytes(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB'],
    index = Math.min(4, Math.floor(Math.log(value) / Math.log(1024)))
  return `${(value / 1024 ** index).toLocaleString('zh-CN', { maximumFractionDigits: index ? 1 : 0 })} ${units[index]}`
}
export const siteOperations = {
  overview: () => http.get<OperationsOverview>('/admin/operations').then((r) => r.data),
  status: () =>
    http
      .get<Pick<Maintenance, 'enabled' | 'mode' | 'message'>>('/operations/status')
      .then((r) => r.data),
  maintenance: (input: Omit<Maintenance, 'updatedAt'>) =>
    http.put<Maintenance>('/admin/operations/maintenance', input).then((r) => r.data),
  backup: () =>
    http.post<{ id: string }>('/admin/operations/backups', { confirmed: true }).then((r) => r.data),
  verify: (id: string) =>
    http.post('/admin/operations/backups/' + encodeURIComponent(id) + '/verify'),
  drill: (id: string) =>
    http
      .post<{ id: string }>('/admin/operations/backups/' + encodeURIComponent(id) + '/drills', {
        confirmed: true,
      })
      .then((r) => r.data),
  audits: (cursor?: number, action = '') =>
    http
      .get<OperationPage<OperationAudit>>('/admin/operations/audits', {
        params: { cursor, action },
      })
      .then((r) => r.data),
  faults: (cursor?: number, category = '') =>
    http
      .get<OperationPage<OperationFault>>('/admin/operations/faults', {
        params: { cursor, category },
      })
      .then((r) => r.data),
}
