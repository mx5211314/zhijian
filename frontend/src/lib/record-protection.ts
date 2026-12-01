import { http } from './api'
import type { PostDetail, User } from '../types'

export type RecordTarget = 'POST' | 'CONTRIBUTION'
export interface DeletionReceipt {
  deletionId: number
  targetType: RecordTarget
  targetId: number
  undoUntil: string
}
export interface TrashItem {
  id: number
  postId: number
  targetType: RecordTarget
  targetId: number
  title: string
  preview: string
  circleName: string
  reason: 'AUTHOR' | 'MANAGER'
  deletedAt: string
  purgeAfter: string
  remainingSeconds: number
  canRestore: boolean
  restoreBlockedReason: string
  canPurge: boolean
}
export interface TrashPage {
  items: TrashItem[]
  nextCursor?: number
  serverTime: string
  retentionDays: number
}
export interface TextVersion {
  title: string
  body: string
  occurredOn?: string
  timeLabel: string
  location: string
  linkUrl: string
}
export interface HistoryEntry {
  id: number
  targetType: RecordTarget
  targetId: number
  author: User
  revision: number
  currentRevision: number
  changedAt: string
  changeKind: 'CREATE' | 'BASELINE' | 'EDIT' | 'RESTORE' | 'RECOVER'
  before?: TextVersion
  after: TextVersion
  canRestore: boolean
}
export interface HistoryPage {
  items: HistoryEntry[]
  nextCursor?: number
}
export const recordProtection = {
  undoDeletion: (id: number) => http.post('/record-protection/deletions/' + id + '/undo'),
  trash: (cursor?: number) =>
    http.get<TrashPage>('/record-protection/trash', { params: { cursor } }).then((r) => r.data),
  restoreDeleted: (type: RecordTarget, id: number) =>
    http.post('/record-protection/trash/' + type + '/' + id + '/restore'),
  purgeDeleted: (type: RecordTarget, id: number, deletionId: number) =>
    http.post('/record-protection/trash/' + type + '/' + id + '/purge', {
      deletionId,
      confirm: true,
    }),
  history: (postId: number, cursor?: number) =>
    http
      .get<HistoryPage>('/posts/' + postId + '/history', { params: { cursor } })
      .then((r) => r.data),
  restoreVersion: (postId: number, versionId: number, revision: number) =>
    http
      .post<PostDetail>('/posts/' + postId + '/history/' + versionId + '/restore', { revision })
      .then((r) => r.data),
}
export function remainingTime(seconds: number): string {
  if (seconds <= 0) return '已到期，等待清理'
  if (seconds >= 86400) return '还可恢复 ' + Math.ceil(seconds / 86400) + ' 天'
  if (seconds >= 3600) return '还可恢复 ' + Math.ceil(seconds / 3600) + ' 小时'
  return '还可恢复 ' + Math.ceil(seconds / 60) + ' 分钟'
}
export function recordTime(value: string): string {
  const date = new Date(/(?:Z|[+-][0-9]{2}:[0-9]{2})$/.test(value) ? value : value + 'Z')
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('zh-CN', { hour12: false })
}
export function versionText(version: TextVersion): string {
  return [
    version.title ? '标题：' + version.title : '',
    version.body,
    version.occurredOn ? '事情日期：' + version.occurredOn : '',
    version.timeLabel ? '时间：' + version.timeLabel : '',
    version.location ? '地点：' + version.location : '',
    version.linkUrl ? '链接：' + version.linkUrl : '',
  ]
    .filter(Boolean)
    .join(String.fromCharCode(10, 10))
}
