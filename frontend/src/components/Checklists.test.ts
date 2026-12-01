import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError, AxiosHeaders } from 'axios'
import { createRenderer, h, nextTick, reactive, ssrContextKey, type Ref } from 'vue'
import CircleChecklists from './CircleChecklists.vue'
import ChecklistMemoryModal from './ChecklistMemoryModal.vue'
import {
  checklistToday,
  checklistOverdue,
  checklistDateValid,
  checklistMemoryDate,
  type Checklist,
  type ChecklistItem,
  type ChecklistPage,
  type ChecklistDetail,
  type ChecklistMemoryResult,
} from '../lib/checklists'

const mocks = vi.hoisted(() => ({
  lists: vi.fn(),
  detail: vi.fn(),
  create: vi.fn(),
  edit: vi.fn(),
  add: vi.fn(),
  editItem: vi.fn(),
  remove: vi.fn(),
  removeItem: vi.fn(),
  claim: vi.fn(),
  complete: vi.fn(),
  memory: vi.fn(),
  upload: vi.fn(),
  ask: vi.fn(),
  message: vi.fn(),
}))
vi.mock('../lib/checklists', async (original) => ({
  ...(await original<typeof import('../lib/checklists')>()),
  checklists: mocks,
}))
vi.mock('../lib/api', () => ({
  http: {},
  api: { upload: mocks.upload },
  errorMessage: (cause: Error) => cause.message,
}))
vi.mock('../stores/space', () => ({
  useSpaceStore: () => ({ message: mocks.message, refreshKey: 0 }),
}))
vi.mock('../stores/confirmation', () => ({ useConfirmationStore: () => ({ ask: mocks.ask }) }))
vi.mock('./BaseModal.vue', () => ({ default: {} }))
vi.mock('./DatePicker.vue', () => ({ default: {} }))
vi.mock('./PhotoOrganizer.vue', () => ({ default: {} }))
const renderer = createRenderer<object, object>({
  patchProp() {},
  insert() {},
  remove() {},
  createElement: () => ({}),
  createText: () => ({}),
  createComment: () => ({}),
  setText() {},
  setElementText() {},
  parentNode: () => null,
  nextSibling: () => null,
})
const unmounts: (() => void)[] = []
function mount<T>(
  component: typeof CircleChecklists | typeof ChecklistMemoryModal,
  props: Record<string, unknown>,
) {
  let state!: T
  const emit = vi.fn()
  const app = renderer.createApp({
    setup() {
      state = component.setup!(props as never, { expose() {}, emit } as never) as unknown as T
      return () => h('div')
    },
  })
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount({})
  unmounts.push(() => app.unmount())
  return { state, emit }
}
const user = { id: 1, username: 'demo', displayName: '圈友', bio: '', avatarColor: 'sage' as const }
function list(id = 7): Checklist {
  return {
    id,
    circleId: 3,
    creator: user,
    title: '想去的地方',
    description: '',
    category: 'WISH',
    revision: 0,
    totalCount: 1,
    completedCount: 0,
    canManage: true,
    canWrite: true,
  }
}
function item(id = 11): ChecklistItem {
  return {
    id,
    listId: 7,
    creator: user,
    title: '海边看日出',
    note: '',
    dueOn: null,
    status: 'OPEN',
    claimed: false,
    assignedToMe: false,
    revision: 0,
    canEdit: true,
    canClaim: true,
    canRelease: false,
    canComplete: true,
    canReopen: false,
    canWriteMemory: false,
  }
}
function page(ids: number[], nextCursor?: number): ChecklistPage {
  return { items: ids.map(list), nextCursor }
}
function detail(ids = [11], nextCursor?: number): ChecklistDetail {
  return { list: list(), items: ids.map(item), nextCursor }
}
function denied(status = 404) {
  return new AxiosError('清单权限变化', undefined, undefined, undefined, {
    status,
    data: {},
    statusText: '',
    headers: {},
    config: { headers: new AxiosHeaders() },
  })
}
async function flush() {
  await Promise.resolve()
  await nextTick()
  await Promise.resolve()
  await nextTick()
}
type ListState = {
  lists: Ref<Checklist[]>
  nextList: Ref<number | undefined>
  items: Ref<ChecklistItem[]>
  nextItem: Ref<number | undefined>
  list: Ref<Checklist | undefined>
  selected: Ref<number | undefined>
  category: Ref<string>
  filter: Ref<string>
  title: Ref<string>
  note: Ref<string>
  dueOn: Ref<string>
  stale: Ref<boolean>
  busy: Ref<boolean>
  editor: Ref<string | undefined>
  formError: Ref<string>
  error: Ref<string>
  retryMore: Ref<boolean>
  memoryItem: Ref<ChecklistItem | undefined>
  load: (more?: boolean) => Promise<void>
  openList: (item: Checklist) => void
  back: () => void
  editList: (item?: Checklist) => void
  editItem: (item?: ChecklistItem) => void
  save: () => Promise<void>
  action: (run: () => Promise<unknown>, message: string) => Promise<void>
}
type MemoryState = {
  title: Ref<string>
  body: Ref<string>
  occurredOn: Ref<string>
  confirmed: Ref<boolean>
  images: Ref<{ id: string; url: string; width: number; height: number }[]>
  blocked: Ref<boolean>
  error: Ref<string>
  save: () => Promise<void>
  close: () => Promise<void>
}
beforeEach(() => {
  vi.clearAllMocks()
  mocks.lists.mockResolvedValue(page([7]))
  mocks.detail.mockResolvedValue(detail())
  mocks.ask.mockResolvedValue(true)
  mocks.create.mockResolvedValue(list())
  mocks.add.mockResolvedValue(item())
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  unmounts.splice(0).forEach((unmount) => unmount())
  vi.restoreAllMocks()
})

describe('共同清单的请求隔离与重试', () => {
  it('清单翻页失败保留结果与游标，重试去重', async () => {
    mocks.lists.mockResolvedValueOnce(page([7, 6], 6))
    const { state } = mount<ListState>(CircleChecklists, reactive({ circleId: 3 }))
    await flush()
    mocks.lists.mockRejectedValueOnce(new Error('翻页失败'))
    await state.load(true)
    expect(state.lists.value.map((x) => x.id)).toEqual([7, 6])
    expect(state.nextList.value).toBe(6)
    expect(state.retryMore.value).toBe(true)
    mocks.lists.mockResolvedValueOnce(page([6, 5]))
    await state.load(state.retryMore.value)
    expect(state.lists.value.map((x) => x.id)).toEqual([7, 6, 5])
    expect(state.stale.value).toBe(false)
  })
  it('事项翻页失败保留当前事项，权限丢失清空所有私密内容', async () => {
    mocks.detail.mockResolvedValueOnce(detail([11, 12], 12))
    const { state } = mount<ListState>(CircleChecklists, reactive({ circleId: 3 }))
    await flush()
    state.openList(list())
    await flush()
    mocks.detail.mockRejectedValueOnce(new Error('下一页中断'))
    await state.load(true)
    expect(state.items.value.map((x) => x.id)).toEqual([11, 12])
    expect(state.nextItem.value).toBe(12)
    mocks.detail.mockRejectedValueOnce(denied())
    await state.load(true)
    expect(state.items.value).toEqual([])
    expect(state.lists.value).toEqual([])
    expect(state.list.value).toBeUndefined()
    expect(state.nextItem.value).toBeUndefined()
  })
  it('切圈后的迟到响应不能恢复旧圈子', async () => {
    const props = reactive({ circleId: 3 }),
      { state } = mount<ListState>(CircleChecklists, props)
    await flush()
    let finish!: (page: ChecklistPage) => void
    mocks.lists.mockReturnValueOnce(
      new Promise<ChecklistPage>((done) => {
        finish = done
      }),
    )
    const old = state.load()
    mocks.lists.mockResolvedValueOnce(page([80]))
    props.circleId = 8
    await flush()
    finish(page([3]))
    await old
    expect(state.lists.value.map((x) => x.id)).toEqual([80])
    expect(state.selected.value).toBeUndefined()
  })
  it('筛选失败保留真实错误，未返回数据前禁止继续写入', async () => {
    const { state } = mount<ListState>(CircleChecklists, reactive({ circleId: 3 }))
    await flush()
    state.openList(list())
    await flush()
    mocks.detail.mockRejectedValueOnce(new Error('筛选失败'))
    state.filter.value = 'done'
    await flush()
    expect(state.items.value).toEqual([])
    expect(state.stale.value).toBe(true)
    expect(state.error.value).toBe('筛选失败')
    const run = vi.fn()
    await state.action(run, '完成')
    expect(run).not.toHaveBeenCalled()
  })
  it('未知创建响应的重试复用幂等键，修改表单后才换键', async () => {
    const { state } = mount<ListState>(CircleChecklists, reactive({ circleId: 3 }))
    await flush()
    state.editList()
    state.title.value = '想去的地方'
    mocks.create.mockRejectedValueOnce(new Error('响应中断'))
    await state.save()
    const original = mocks.create.mock.calls[0]![1]
    expect(original.requestKey).toMatch(/^[0-9a-f-]{36}$/)
    await state.save()
    expect(mocks.create.mock.calls[1]![1]).toEqual(original)
    state.editList()
    state.title.value = '准备的东西'
    await state.save()
    expect(mocks.create.mock.calls[2]![1].requestKey).not.toBe(original.requestKey)
  })
  it('创建成功后的刷新失败不显示成提交失败，也不会再开创建窗口', async () => {
    const { state } = mount<ListState>(CircleChecklists, reactive({ circleId: 3 }))
    await flush()
    state.editList()
    state.title.value = '心愿'
    mocks.detail.mockRejectedValueOnce(new Error('刷新中断'))
    await state.save()
    expect(state.editor.value).toBeUndefined()
    expect(state.formError.value).toBe('')
    expect(state.error.value).toBe('刷新中断')
    expect(mocks.message).toHaveBeenCalledWith('共同清单已留下')
  })
  it('版本冲突停止后续写入，刷新成功后才允许重试', async () => {
    const { state } = mount<ListState>(CircleChecklists, reactive({ circleId: 3 }))
    await flush()
    state.openList(list())
    await flush()
    const run = vi.fn().mockRejectedValue(denied(409))
    await state.action(run, '完成')
    await state.action(run, '完成')
    expect(run).toHaveBeenCalledTimes(1)
    expect(state.stale.value).toBe(true)
    await state.load()
    expect(state.stale.value).toBe(false)
  })
  it('归档和非法日期不发送写请求', async () => {
    const props = reactive({ circleId: 3, archived: false }),
      { state } = mount<ListState>(CircleChecklists, props)
    await flush()
    state.openList(list())
    await flush()
    state.editItem()
    state.title.value = '带帐篷'
    state.dueOn.value = '2026-02-30'
    await state.save()
    expect(mocks.add).not.toHaveBeenCalled()
    expect(state.formError.value).toContain('有效')
    state.dueOn.value = ''
    props.archived = true
    await state.save()
    expect(mocks.add).not.toHaveBeenCalled()
  })
})

describe('手动留念与日期边界', () => {
  function memoryMount() {
    return mount<MemoryState>(
      ChecklistMemoryModal,
      reactive({
        circleId: 3,
        item: {
          ...item(),
          status: 'DONE' as const,
          revision: 1,
          completedAt: '2026-11-25T17:00:00Z',
          canWriteMemory: true,
        },
      }),
    )
  }
  it('没有感想或确认发布时不自动生成回忆', async () => {
    const { state } = memoryMount()
    await state.save()
    expect(mocks.memory).not.toHaveBeenCalled()
    state.body.value = '记住这一刻'
    await state.save()
    expect(mocks.memory).not.toHaveBeenCalled()
    expect(state.occurredOn.value).toBe('2026-11-26')
  })
  it('带照片和版本手动发布，未知响应重试保持内容', async () => {
    const { state, emit } = memoryMount()
    state.body.value = '一起看到日出'
    state.confirmed.value = true
    state.images.value = [{ id: 'photo-1', url: '', width: 20, height: 20 }]
    mocks.memory.mockRejectedValueOnce(new Error('响应中断'))
    await state.save()
    const original = mocks.memory.mock.calls[0]![3]
    const result: ChecklistMemoryResult = {
      item: { ...item(), status: 'DONE', memoryPostId: 99 },
      postId: 99,
    }
    mocks.memory.mockResolvedValueOnce(result)
    await state.save()
    expect(original.mediaIds).toEqual(['photo-1'])
    expect(original.revision).toBe(1)
    expect(mocks.memory.mock.calls[1]![3]).toEqual(original)
    expect(emit).toHaveBeenCalledWith('saved', result)
  })
  it('留念冲突不自动重新发布，权限失效移除照片', async () => {
    const { state, emit } = memoryMount()
    state.body.value = '感想'
    state.confirmed.value = true
    mocks.memory.mockRejectedValueOnce(denied(409))
    await state.save()
    await state.save()
    expect(mocks.memory).toHaveBeenCalledTimes(1)
    expect(state.blocked.value).toBe(true)
    expect(emit).toHaveBeenCalledWith('conflict')
    const second = memoryMount()
    second.state.body.value = '感想'
    second.state.confirmed.value = true
    second.state.images.value = [{ id: 'photo', url: '', width: 1, height: 1 }]
    mocks.memory.mockRejectedValueOnce(denied())
    await second.state.save()
    expect(second.state.images.value).toEqual([])
    expect(second.emit).toHaveBeenCalledWith('unavailable')
  })
  it('关闭已填写留念遵循站内确认结果', async () => {
    const { state, emit } = memoryMount()
    state.body.value = '尚未发布'
    mocks.ask.mockResolvedValueOnce(false)
    await state.close()
    expect(emit).not.toHaveBeenCalledWith('close')
    await state.close()
    expect(emit).toHaveBeenCalledWith('close')
  })
  it('北京时间跨日、截止日结束与闰年日期一致', () => {
    expect(checklistToday(new Date('2026-11-25T16:00:00Z'))).toBe('2026-11-26')
    expect(checklistMemoryDate({ ...item(), completedAt: '2026-11-25T23:30:00-08:00' })).toBe(
      '2026-11-26',
    )
    expect(checklistOverdue({ dueOn: '2026-11-26', status: 'OPEN' }, '2026-11-26')).toBe(false)
    expect(checklistOverdue({ dueOn: '2026-11-25', status: 'OPEN' }, '2026-11-26')).toBe(true)
    expect(checklistOverdue({ dueOn: '2026-11-25', status: 'DONE' }, '2026-11-26')).toBe(false)
    expect(checklistDateValid('2028-02-29')).toBe(true)
    expect(checklistDateValid('2026-02-29')).toBe(false)
    expect(checklistDateValid('2101-01-01')).toBe(false)
  })
})
