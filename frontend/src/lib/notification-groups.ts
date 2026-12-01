import { http } from './api'
import { interactionLabel } from './circle-interactions'
import type { CursorPage, Notification, User } from '../types'
import type { InteractionCategory } from './notification-categories'

export interface NotificationGroup {
  id: number
  latest: Notification
  actors: User[]
  actorCount: number
  count: number
  unreadCount: number
}
export interface NotificationGroupPage extends CursorPage<NotificationGroup> { unreadCount: number }

export const notificationGroups = {
  page: (cursor?: number, signal?: AbortSignal, category?: InteractionCategory) =>
    http.get<NotificationGroupPage>('/notifications/groups/page', { params: { cursor, category }, signal }).then(r => r.data),
  items: (id: number, cursor?: number, signal?: AbortSignal, category?: InteractionCategory) =>
    http.get<CursorPage<Notification>>(`/notifications/groups/${id}/items`, { params: { cursor, category }, signal }).then(r => r.data),
  read: (ids: number[], category?: InteractionCategory) => http.put<{ markedCount: number }>('/notifications/groups/read', { ids }, { params: { category } }).then(r => r.data),
}

export function notificationGroupLabel(group: NotificationGroup) {
  if (group.count === 1) return `${group.latest.actor.displayName} ${interactionLabel(group.latest)}`
  const names = group.actors.map(actor => actor.displayName).join('、')
  const people = group.actorCount > group.actors.length
    ? `${names}等 ${group.actorCount} 位朋友` : names
  const action = group.latest.kind === 'COMMENT' || group.latest.kind === 'CONTRIBUTION'
    ? '回应了你的记录' : interactionLabel(group.latest)
  return `${people}${action}。`
}

/** 与服务端北京时间自然日及互动语义保持一致，用于刷新后的卡片去重。 */
export function notificationGroupKey(group: NotificationGroup) {
  const n = group.latest
  const utc = /(?:Z|[+-]\d{2}:?\d{2})$/.test(n.createdAt) ? n.createdAt : n.createdAt + 'Z'
  const day = new Date(new Date(utc).getTime() + 8 * 3600000).toISOString().slice(0, 10)
  const semantic = n.kind === 'COMMENT' || n.kind === 'CONTRIBUTION' ? 'RESPONSE' : `${n.kind}:${n.targetType ?? n.kind}`
  return `${n.postId}:${day}:${semantic}`
}
