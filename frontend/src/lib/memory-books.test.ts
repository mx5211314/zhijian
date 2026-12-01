import { describe, expect, it, vi } from 'vitest'
vi.mock('./api', () => ({ http: {} }))
import { bookEdit, moveBookItem, periodRange, type BookDetail } from './memory-books'

describe('回忆册真实范围与编排', () => {
  it('正确处理月末、闰年和年度，不按浏览器时区偏移', () => {
    expect(periodRange('MONTHLY', '2024-02')).toEqual({ from: '2024-02-01', to: '2024-02-29' })
    expect(periodRange('MONTHLY', '2025-02')).toEqual({ from: '2025-02-01', to: '2025-02-28' })
    expect(periodRange('YEARLY', '2026')).toEqual({ from: '2026-01-01', to: '2026-12-31' })
    expect(() => periodRange('MONTHLY', '2026-13')).toThrow()
    expect(() => periodRange('MONTHLY', '2026')).toThrow()
  })
  it('移动条目保留相同对象，越界不变', () => {
    const a = { id: 1 },
      b = { id: 2 },
      items = [a, b]
    moveBookItem(items, 1, -1)
    expect(items).toEqual([b, a])
    expect(items[1]).toBe(a)
    moveBookItem(items, 0, -1)
    expect(items).toEqual([b, a])
  })
  it('编辑副本不修改读取对象，保留照片顺序和精确 revision', () => {
    const detail = {
      book: { revision: 7, title: '八月' },
      description: '扉页',
      entries: [
        {
          id: 2,
          title: '海边',
          body: '真实文字',
          chapter: '旅行',
          images: [{ id: 'b' }, { id: 'a' }],
        },
      ],
    } as BookDetail
    const edit = bookEdit(detail)
    expect(edit).toMatchObject({
      revision: 7,
      coverMediaId: null,
      entries: [{ mediaIds: ['b', 'a'] }],
    })
    edit.entries[0]!.body = '手动修改'
    edit.entries[0]!.mediaIds.reverse()
    expect(detail.entries[0]!.body).toBe('真实文字')
    expect(detail.entries[0]!.images[0]!.id).toBe('b')
  })
  it('参与人编辑为副本，旧版数据默认使用森林封面', () => {
    const detail = {
      book: { revision: 1, title: '旅行' },
      description: '',
      participants: ['小满'],
      entries: [],
    } as unknown as BookDetail
    const edit = bookEdit(detail)
    edit.participants.push('林间')
    expect(detail.participants).toEqual(['小满'])
    expect(edit.coverTheme).toBe('FOREST')
  })
})
