import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRenderer, h, nextTick, ssrContextKey, type Ref } from 'vue'
import RecordTrashView from './RecordTrashView.vue'
import type { TrashItem, TrashPage } from '../lib/record-protection'

const mocks = vi.hoisted(() => ({
  trash: vi.fn(),
  restoreDeleted: vi.fn(),
  purgeDeleted: vi.fn(),
  ask: vi.fn(),
  changed: vi.fn(),
  message: vi.fn(),
}))
vi.mock('../lib/record-protection', async (original) => ({
  ...(await original<typeof import('../lib/record-protection')>()),
  recordProtection: mocks,
}))
vi.mock('../stores/space', () => ({ useSpaceStore: () => ({ ...mocks, refreshKey: 0 }) }))
vi.mock('../stores/confirmation', () => ({ useConfirmationStore: () => mocks }))

type State = {
  items: Ref<TrashItem[]>
  busy: Ref<number | undefined>
  loading: Ref<boolean>
  itemErrors: Ref<Record<number, string>>
  load: (more?: boolean) => Promise<void>
  purge: (item: TrashItem) => Promise<void>
  restore: (item: TrashItem) => Promise<void>
  left: (item: TrashItem) => number
}
const renderer = createRenderer<object, object>({
  patchProp: () => {},
  insert: () => {},
  remove: () => {},
  createElement: () => ({}),
  createText: () => ({}),
  createComment: () => ({}),
  setText: () => {},
  setElementText: () => {},
  parentNode: () => null,
  nextSibling: () => null,
})
const unmounts: (() => void)[] = []
function setup() {
  let state!: State
  const app = renderer.createApp({
    setup() {
      state = RecordTrashView.setup!({}, { expose: () => {} } as never) as unknown as State
      return () => h('div')
    },
  })
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount({})
  const unmount = () => app.unmount()
  unmounts.push(unmount)
  return { state, unmount }
}
function item(id = 1): TrashItem {
  return {
    id,
    postId: 10,
    targetType: 'POST',
    targetId: 10,
    title: '被删除的记录',
    preview: '正文',
    circleName: '测试圈',
    reason: 'AUTHOR',
    deletedAt: '2026-11-27T00:00:00',
    purgeAfter: '2026-12-27T00:00:00',
    remainingSeconds: 2592000,
    canRestore: true,
    restoreBlockedReason: '',
    canPurge: true,
  }
}
function page(items: TrashItem[], nextCursor?: number): TrashPage {
  return { items, nextCursor, serverTime: '2026-11-27T00:00:00', retentionDays: 30 }
}
async function flush() {
  await Promise.resolve()
  await Promise.resolve()
  await nextTick()
}
beforeEach(() => {
  vi.resetAllMocks()
  mocks.trash.mockResolvedValue(page([item()]))
  mocks.ask.mockResolvedValue(true)
  mocks.purgeDeleted.mockResolvedValue(undefined)
  mocks.restoreDeleted.mockResolvedValue(undefined)
  mocks.changed.mockResolvedValue(undefined)
})
afterEach(() => {
  unmounts.splice(0).forEach((unmount) => unmount())
  vi.useRealTimers()
})

describe('删除保护回收站', () => {
  it.each(['restore', 'purge'] as const)(
    '%s 成功保留已翻开的条目和下一页位置',
    async (operation) => {
      mocks.trash.mockResolvedValueOnce(page([item(1)], 1))
      const { state } = setup()
      await flush()
      mocks.trash.mockResolvedValueOnce(page([item(2), item(3)], 3))
      await state.load(true)
      const before = mocks.trash.mock.calls.length
      await state[operation](state.items.value.find((row) => row.id === 2)!)
      expect(state.items.value.map((row) => row.id)).toEqual([1, 3])
      expect(mocks.trash).toHaveBeenCalledTimes(before)
      mocks.trash.mockResolvedValueOnce(page([item(4)]))
      await state.load(true)
      expect(mocks.trash).toHaveBeenLastCalledWith(3)
      expect(state.items.value.map((row) => row.id)).toEqual([1, 3, 4])
    },
  )

  it('取消二次确认不发送永久删除请求', async () => {
    const { state } = setup()
    await flush()
    mocks.ask.mockResolvedValueOnce(false)
    await state.purge(state.items.value[0]!)
    expect(mocks.ask).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '永久删除这条记录？',
        tone: 'danger',
        message: expect.stringContaining('无法恢复'),
      }),
    )
    expect(mocks.purgeDeleted).not.toHaveBeenCalled()
    expect(state.items.value).toHaveLength(1)
  })
  it('确认后绑定本次删除编号，成功移除并刷新列表', async () => {
    const { state } = setup()
    await flush()
    mocks.trash.mockResolvedValueOnce(page([]))
    await state.purge(state.items.value[0]!)
    expect(mocks.purgeDeleted).toHaveBeenCalledWith('POST', 10, 1)
    expect(state.items.value).toEqual([])
    expect(mocks.changed).toHaveBeenCalledOnce()
    expect(mocks.message).toHaveBeenCalledWith('已永久删除，无法恢复。')
    expect(state.busy.value).toBeUndefined()
  })
  it('失败保留条目并显示行内原因，可以重试', async () => {
    const { state } = setup()
    await flush()
    const row = state.items.value[0]!
    mocks.purgeDeleted.mockRejectedValueOnce(new Error('这条内容仍被其他功能引用'))
    await state.purge(row)
    expect(state.items.value).toHaveLength(1)
    expect(state.itemErrors.value[1]).toContain('仍被其他功能引用')
    expect(state.busy.value).toBeUndefined()
    mocks.trash.mockResolvedValueOnce(page([]))
    await state.purge(row)
    expect(mocks.purgeDeleted).toHaveBeenCalledTimes(2)
    expect(state.items.value).toEqual([])
  })
  it('管理删除不能触发永久删除，补充使用独立的风险提示', async () => {
    const { state } = setup()
    await flush()
    await state.purge({ ...item(), reason: 'MANAGER', canPurge: false })
    expect(mocks.ask).not.toHaveBeenCalled()
    const addition = { ...item(), targetType: 'CONTRIBUTION' as const, targetId: 9 }
    state.items.value = [addition]
    await state.purge(addition)
    expect(mocks.ask).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '永久删除这段补充？',
        message: expect.stringContaining('这段补充及其修改历史'),
      }),
    )
    expect(mocks.purgeDeleted).toHaveBeenCalledWith('CONTRIBUTION', 9, 1)
  })
  it('确认期间条目被刷新替换或页面卸载不再写入', async () => {
    const { state, unmount } = setup()
    await flush()
    let answer!: (accepted: boolean) => void
    mocks.ask.mockImplementationOnce(
      () =>
        new Promise<boolean>((resolve) => {
          answer = resolve
        }),
    )
    const pending = state.purge(state.items.value[0]!)
    state.items.value = [item(2)]
    answer(true)
    await pending
    expect(mocks.purgeDeleted).not.toHaveBeenCalled()
    mocks.ask.mockImplementationOnce(
      () =>
        new Promise<boolean>((resolve) => {
          answer = resolve
        }),
    )
    const leaving = state.purge(state.items.value[0]!)
    unmount()
    unmounts.pop()
    answer(true)
    await leaving
    expect(mocks.purgeDeleted).not.toHaveBeenCalled()
  })
  it('永久删除进行中禁用重复写入和恢复', async () => {
    const { state } = setup()
    await flush()
    let complete!: () => void
    mocks.purgeDeleted.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          complete = resolve
        }),
    )
    const row = state.items.value[0]!
    const pending = state.purge(row)
    await flush()
    await state.purge(row)
    await state.restore(row)
    expect(mocks.ask).toHaveBeenCalledOnce()
    expect(mocks.purgeDeleted).toHaveBeenCalledOnce()
    expect(mocks.restoreDeleted).not.toHaveBeenCalled()
    complete()
    await pending
  })
  it('分页合并不重置旧条目的剩余时间', async () => {
    vi.useFakeTimers()
    const { state } = setup()
    await flush()
    vi.advanceTimersByTime(65000)
    expect(state.left(state.items.value[0]!)).toBe(2591935)
    mocks.trash.mockResolvedValueOnce(page([item(), item(2)]))
    await state.load(true)
    expect(state.items.value).toHaveLength(2)
    expect(state.left(state.items.value[0]!)).toBe(2591935)
  })
})
