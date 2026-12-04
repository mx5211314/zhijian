import type { Draft } from '../types'
import { randomUuid } from './crypto'

export const DRAFT_REVISION_EVENT = 'between:draft-revision'

export interface DraftRevisionNotice {
  ownerId: number
  kind: 'draft' | 'edit'
  remoteId: number
  revision: number
}

/** 服务端时间以 UTC 存储，兼容带时区的本机恢复时间。 */
export function draftTime(value: string): number {
  return Date.parse(/[zZ]$|[+-]\d{2}:?\d{2}$/.test(value) ? value : value + 'Z') || 0
}

export function savedTime(value: string | number): string {
  const time = typeof value === 'number' ? value : draftTime(value)
  return time ? new Date(time).toLocaleString('zh-CN', { hour12: false }) : ''
}

export function shortSavedTime(value: string | number, now = Date.now()): string {
  const time = typeof value === 'number' ? value : draftTime(value)
  if (!time) return ''
  const date = new Date(time)
  const current = new Date(now)
  const pad = (part: number) => String(part).padStart(2, '0')
  const hm = pad(date.getHours()) + ':' + pad(date.getMinutes())
  const sameDay =
    date.getFullYear() === current.getFullYear() &&
    date.getMonth() === current.getMonth() &&
    date.getDate() === current.getDate()
  return sameDay ? hm : pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + ' ' + hm
}

export function recentDrafts(drafts: Draft[]): Draft[] {
  return [...drafts].sort((a, b) => draftTime(b.updatedAt) - draftTime(a.updatedAt) || b.id - a.id)
}

export function announceDraftRevision(notice: DraftRevisionNotice): void {
  try {
    localStorage.setItem(
      DRAFT_REVISION_EVENT,
      JSON.stringify({ ...notice, nonce: randomUuid() }),
    )
  } catch {
    // 标签页通知不可用时，聚焦检查和服务端 revision 检查继续生效。
  }
}

export function readDraftRevision(value: string | null): DraftRevisionNotice | undefined {
  try {
    const notice = JSON.parse(value ?? 'null') as DraftRevisionNotice | null
    if (
      notice &&
      Number.isSafeInteger(notice.ownerId) &&
      notice.ownerId > 0 &&
      Number.isSafeInteger(notice.remoteId) &&
      notice.remoteId > 0 &&
      Number.isSafeInteger(notice.revision) &&
      notice.revision >= 0 &&
      (notice.kind === 'draft' || notice.kind === 'edit')
    )
      return notice
  } catch {
    // 其他页面写入的损坏通知不应打断本机编辑。
  }
  return undefined
}
