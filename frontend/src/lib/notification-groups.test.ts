import { describe, expect, it } from 'vitest'
import { notificationGroupKey, notificationGroupLabel, type NotificationGroup } from './notification-groups'
import type { Notification, User } from '../types'

const actor = (id: number, displayName: string) => ({ id, displayName, avatarColor: 'sage' }) as User
function group(options: Partial<NotificationGroup> = {}): NotificationGroup {
  const latest: Notification = { id: 5, postId: 1, postTitle: '海边', actor: actor(1, '小王'), kind: 'COMMENT', body: '一起', read: false, createdAt: '2026-11-27T08:00:00' }
  return { id: 5, latest, actors: [latest.actor, actor(2, '小李')], count: 3, actorCount: 3, unreadCount: 3, ...options }
}
describe('合并通知文案与分组键', () => {
  it('显示去重朋友人数，单人多次回应不虚增人数', () => {
    expect(notificationGroupLabel(group())).toBe('小王、小李等 3 位朋友回应了你的记录。')
    expect(notificationGroupLabel(group({ actors: [actor(1, '小王')], actorCount: 1, count: 9 }))).toBe('小王回应了你的记录。')
    expect(notificationGroupLabel(group({ actorCount: 2, count: 2 }))).toBe('小王、小李回应了你的记录。')
  })
  it('单条保持具体语义，合并后回复和提及仍有自己的文案', () => {
    const item = group({ count: 1 })
    expect(notificationGroupLabel(item)).toBe('小王 评论了你的记录')
    item.latest.kind = 'REPLY'; item.count = 2; item.actorCount = 2
    expect(notificationGroupLabel(item)).toContain('回复了你的评论')
    item.latest.kind = 'MENTION'; item.latest.targetType = 'CONTRIBUTION'
    expect(notificationGroupLabel(item)).toContain('在补充回忆中提到了你')
  })
  it('跨 UTC 零点保持北京时间同一天，跨北京时间零点分组', () => {
    const first = group(), next = group()
    first.latest.createdAt = '2026-11-26T23:59:00'
    next.latest.createdAt = '2026-11-27T00:01:00Z'
    expect(notificationGroupKey(first)).toBe(notificationGroupKey(next))
    next.latest.createdAt = '2026-11-27T16:00:00Z'
    expect(notificationGroupKey(first)).not.toBe(notificationGroupKey(next))
  })
  it('评论和补充合并，记录与提及目标类型隔离', () => {
    const a = group(), b = group(); b.latest.kind = 'CONTRIBUTION'
    expect(notificationGroupKey(a)).toBe(notificationGroupKey(b))
    b.latest.postId = 9
    expect(notificationGroupKey(a)).not.toBe(notificationGroupKey(b))
    b.latest.postId = 1; a.latest.kind = b.latest.kind = 'MENTION'
    a.latest.targetType = 'COMMENT'; b.latest.targetType = 'CONTRIBUTION'
    expect(notificationGroupKey(a)).not.toBe(notificationGroupKey(b))
  })
})
