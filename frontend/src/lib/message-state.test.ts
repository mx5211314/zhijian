import { describe, expect, it } from 'vitest'
import { mergeConversations, mergeMessageThread } from './message-state'
import type { Conversation, MessageThread } from './social-api'
const row = (id: number, updatedAt = '2026-12-04T10:00:00'): Conversation => ({ id, updatedAt, peer: { id: 2, displayName: '圈友', avatarColor: 'sage' }, status: 'ACCEPTED', incoming: true, blocked: false, canSend: true, unreadCount: 1, preview: '消息' })
const thread = (start: number, end: number, cursor: number | null, id = 1): MessageThread => ({
  conversation: row(id), nextCursor: cursor, messages: Array.from({ length: end - start + 1 }, (_, index) => ({ id: start + index, body: '消息', mine: false, removed: false, createdAt: '2026-12-04T10:00:00' })),
})
describe('私信消息合并', () => {
  it('轮询、发送和状态响应保留已加载历史及游标，同时更新移除状态', () => {
    let current = mergeMessageThread(thread(41, 80, 41), thread(1, 40, null), true)
    const refresh = thread(42, 81, 42)
    refresh.messages[0] = { ...refresh.messages[0]!, body: '该消息已被移除', removed: true }
    current = mergeMessageThread(current, refresh)
    expect(current.messages).toHaveLength(81)
    expect(new Set(current.messages.map(message => message.id)).size).toBe(81)
    expect(current.messages.find(message => message.id === 42)?.removed).toBe(true)
    expect(current.nextCursor).toBeNull()
    expect(mergeMessageThread(current, thread(43, 82, 43)).nextCursor).toBeNull()
  })
  it('读取更早一页只推进历史边界，新会话不混入旧消息', () => {
    const current = mergeMessageThread(thread(81, 120, 81), thread(41, 80, 41), true)
    expect(current.messages).toHaveLength(80)
    expect(current.nextCursor).toBe(41)
    expect(mergeMessageThread(current, thread(1, 2, null, 2)).messages).toHaveLength(2)
  })
  it('会话合并按最近活动和相同时间的编号排序，刷新不产生重复', () => {
    expect(mergeConversations([row(2), row(1)], [row(1, '2026-12-04T11:00:00'), row(3)]).map(item => item.id)).toEqual([1, 3, 2])
  })
})
