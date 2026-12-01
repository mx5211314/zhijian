import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useSpaceStore } from './space'
import type { Post } from '../types'
const api = vi.hoisted(() => ({ circles: vi.fn(), notificationsPage: vi.fn(), archivedCirclesPage: vi.fn() }))
vi.mock('../lib/api', () => ({ api, errorMessage: (cause: Error) => cause.message }))
beforeEach(() => {
  setActivePinia(createPinia()); vi.clearAllMocks()
  api.circles.mockResolvedValue([])
  api.notificationsPage.mockResolvedValue({ items: [], unreadCount: 0 })
  api.archivedCirclesPage.mockResolvedValue({ items: [] })
})
describe('详情互动更新', () => {
  it('广播单条最新记录并刷新通知，保留列表分页标记，退出清空旧内容', async () => {
    const space = useSpaceStore(), post = { id: 8, commentCount: 2 } as Post
    await space.changed(post)
    expect(space.postChange?.post).toEqual(post)
    expect(space.refreshKey).toBe(0)
    expect(api.notificationsPage).toHaveBeenCalledTimes(1)
    space.reset()
    expect(space.postChange).toBeUndefined()
  })
  it('同一记录连续互动也广播新事件，未传记录时维持完整刷新', async () => {
    const space = useSpaceStore(), post = { id: 8, commentCount: 2 } as Post
    await space.changed(post)
    const previous = space.postChange
    await space.changed(post)
    expect(space.postChange).not.toBe(previous)
    await space.changed()
    expect(space.refreshKey).toBe(1)
    space.reset()
  })
})
