import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError, AxiosHeaders } from 'axios'
import { createRenderer, h, nextTick, reactive, ssrContextKey, type Ref } from 'vue'
import CircleActivities from './CircleActivities.vue'
import ActivityEditor from './ActivityEditorModal.vue'
import ActivityDetail from './ActivityDetailModal.vue'
import type {
  ActivityFilter,
  ActivityPage,
  ActivityParticipant,
  ActivityResponse,
  CircleActivity,
} from '../types'

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  edit: vi.fn(),
  detail: vi.fn(),
  respond: vi.fn(),
  cancel: vi.fn(),
  participants: vi.fn(),
  memory: vi.fn(),
  ask: vi.fn(),
  openComposer: vi.fn(),
  message: vi.fn(),
}))
vi.mock('../lib/api', () => ({
  api: {
    activities: mocks.list,
    createActivity: mocks.create,
    editActivity: mocks.edit,
    activity: mocks.detail,
    respondActivity: mocks.respond,
    cancelActivity: mocks.cancel,
    activityParticipants: mocks.participants,
    activityMemory: mocks.memory,
  },
  errorMessage: (error: Error) => error.message,
}))
vi.mock('../stores/space', () => ({
  useSpaceStore: () => ({
    refreshKey: 0,
    message: mocks.message,
    openComposer: mocks.openComposer,
  }),
}))
vi.mock('../stores/confirmation', () => ({ useConfirmationStore: () => ({ ask: mocks.ask }) }))
vi.mock('./BaseModal.vue', () => ({ default: {} }))
vi.mock('./Avatar.vue', () => ({ default: {} }))

const unmounts: (() => void)[] = []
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
function mount<T>(
  component: typeof CircleActivities | typeof ActivityEditor | typeof ActivityDetail,
  props: Record<string, unknown>,
) {
  let state!: T
  const emit = vi.fn()
  const app = renderer.createApp({
    setup() {
      state = component.setup!(props as never, { expose: () => {}, emit } as never) as unknown as T
      return () => h('div')
    },
  })
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount({})
  unmounts.push(() => app.unmount())
  return { state, emit }
}
function activity(id = 1): CircleActivity {
  return {
    id,
    circleId: 7,
    creator: { id: 1, username: 'owner', displayName: 'Xin', bio: '', avatarColor: 'sage' },
    title: '周末聚一聚',
    description: '沿着河边散步',
    startsAt: '2026-11-25T10:00:00Z',
    endsAt: '2026-11-25T12:00:00Z',
    location: '河边',
    status: 'PLANNED',
    phase: 'UPCOMING',
    revision: 0,
    cancelReason: '',
    myResponse: null,
    goingCount: 0,
    tentativeCount: 0,
    declinedCount: 0,
    canEdit: true,
    canCancel: true,
    canComplete: false,
    canRespond: true,
    canWriteMemory: false,
  }
}
function page(ids: number[], nextCursor?: string): ActivityPage {
  return { items: ids.map(activity), nextCursor, now: '2026-11-23T06:00:00Z' }
}
function denied(status: number) {
  return new AxiosError('权限已变化', undefined, undefined, undefined, {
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
beforeEach(() => {
  vi.clearAllMocks()
  mocks.list.mockResolvedValue(page([]))
  mocks.create.mockResolvedValue(activity())
  mocks.edit.mockResolvedValue(activity())
  mocks.detail.mockResolvedValue(activity())
  mocks.participants.mockResolvedValue({ items: [] })
  mocks.ask.mockResolvedValue(true)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  unmounts.splice(0).forEach((unmount) => unmount())
  vi.restoreAllMocks()
})

type ListState = {
  filter: Ref<ActivityFilter>
  items: Ref<CircleActivity[]>
  cursor: Ref<string | undefined>
  error: Ref<string>
  retryMore: Ref<boolean>
  selectedId: Ref<number | undefined>
  load: (more?: boolean) => Promise<void>
}
describe('活动列表加载', () => {
  it('月份分组使用北京时间，翻页后仍保留服务端顺序', async () => {
    const first = { ...activity(1), startsAt: '2027-01-31T16:30:00Z' }
    const second = { ...activity(2), startsAt: '2027-02-20T10:00:00Z' }
    const third = { ...activity(3), startsAt: '2027-03-01T00:00:00+08:00' }
    mocks.list.mockResolvedValueOnce({ items: [first], nextCursor: 'next' })
    const { state } = mount<
      ListState & { monthGroups: Ref<{ key: string; items: CircleActivity[] }[]> }
    >(CircleActivities, reactive({ circleId: 7, archived: false }))
    await flush()
    mocks.list.mockResolvedValueOnce({ items: [second, third] })
    await state.load(true)
    expect(
      state.monthGroups.value.map((group) => [group.key, group.items.map((item) => item.id)]),
    ).toEqual([
      ['2027-02', [1, 2]],
      ['2027-03', [3]],
    ])
  })
  it('下一页失败保留旧结果、原游标重试并去重', async () => {
    mocks.list.mockResolvedValueOnce(page([1], 'cursor-1'))
    const { state } = mount<ListState>(CircleActivities, reactive({ circleId: 7, archived: false }))
    await flush()
    mocks.list.mockRejectedValueOnce(new Error('下一页失败'))
    await state.load(true)
    expect(state.items.value.map((item) => item.id)).toEqual([1])
    expect(state.cursor.value).toBe('cursor-1')
    expect(state.retryMore.value).toBe(true)
    mocks.list.mockResolvedValueOnce(page([1, 2]))
    await state.load(state.retryMore.value)
    expect(mocks.list).toHaveBeenLastCalledWith(
      7,
      expect.objectContaining({ cursor: 'cursor-1' }),
      expect.any(AbortSignal),
    )
    expect(state.items.value.map((item) => item.id)).toEqual([1, 2])
  })
  it('切圈清空旧结果和详情，迟到响应不能覆盖', async () => {
    const props = reactive({ circleId: 7, archived: false })
    const { state } = mount<ListState>(CircleActivities, props)
    await flush()
    let finish!: (page: ActivityPage) => void
    mocks.list.mockReturnValueOnce(
      new Promise<ActivityPage>((done) => {
        finish = done
      }),
    )
    const old = state.load()
    state.selectedId.value = 1
    mocks.list.mockResolvedValueOnce(page([8]))
    props.circleId = 8
    await flush()
    finish(page([1]))
    await old
    expect(state.items.value.map((item) => item.id)).toEqual([8])
    expect(state.selectedId.value).toBeUndefined()
  })
  it('退圈明确 404 时清空已有私密结果而不是继续展示', async () => {
    mocks.list.mockResolvedValueOnce(page([1], 'cursor'))
    const { state } = mount<ListState>(CircleActivities, reactive({ circleId: 7, archived: false }))
    await flush()
    state.selectedId.value = 1
    mocks.list.mockRejectedValueOnce(denied(404))
    await state.load(true)
    expect(state.items.value).toEqual([])
    expect(state.cursor.value).toBeUndefined()
    expect(state.selectedId.value).toBeUndefined()
    expect(state.retryMore.value).toBe(false)
  })
})

type EditorState = {
  fieldErrors: Ref<Partial<Record<'title' | 'start' | 'end' | 'deadline', string>>>
  title: Ref<string>
  start: Ref<string>
  end: Ref<string>
  error: Ref<string>
  busy: Ref<boolean>
  conflict: Ref<boolean>
  unconfirmed: Ref<unknown>
  save: () => Promise<void>
  reloadLatest: () => Promise<void>
  close: () => Promise<void>
}
describe('活动编辑与幂等提交', () => {
  it('日期错误不发请求，正确提交显式 +08:00 和 UUID', async () => {
    const { state, emit } = mount<EditorState>(
      ActivityEditor,
      reactive({ open: true, circleId: 7 }),
    )
    state.title.value = '小聚'
    state.start.value = '2026-11-25T18:00'
    state.end.value = '2026-11-25T17:00'
    await state.save()
    expect(mocks.create).not.toHaveBeenCalled()
    expect(state.fieldErrors.value.end).toContain('晚于')
    state.end.value = '2026-11-25T20:00'
    await state.save()
    expect(mocks.create).toHaveBeenCalledWith(
      7,
      expect.objectContaining({
        startsAt: '2026-11-25T18:00:00+08:00',
        requestKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
      }),
    )
    expect(emit).toHaveBeenCalledWith('saved', expect.objectContaining({ id: 1 }))
  })
  it('未知提交结果始终复用原内容和键，重试不重复创建', async () => {
    const { state } = mount<EditorState>(ActivityEditor, reactive({ open: true, circleId: 7 }))
    state.title.value = '小聚'
    mocks.create.mockRejectedValueOnce(new AxiosError('连接中断'))
    await state.save()
    const original = mocks.create.mock.calls[0]![1]
    expect(state.unconfirmed.value).toBeDefined()
    state.title.value = '测试强行改变'
    await state.save()
    expect(mocks.create.mock.calls[1]![1]).toEqual(original)
    expect(state.unconfirmed.value).toBeUndefined()
  })
  it('编辑版本冲突保留输入，确认后读取最新再提交', async () => {
    const { state } = mount<EditorState>(
      ActivityEditor,
      reactive({ open: true, circleId: 7, activity: activity() }),
    )
    state.title.value = '未保存修改'
    mocks.edit.mockRejectedValueOnce(denied(409))
    await state.save()
    expect(state.title.value).toBe('未保存修改')
    expect(state.conflict.value).toBe(true)
    mocks.detail.mockResolvedValueOnce({ ...activity(), title: '朋友的新约定', revision: 3 })
    await state.reloadLatest()
    expect(state.title.value).toBe('朋友的新约定')
    expect(state.conflict.value).toBe(false)
    await state.save()
    expect(mocks.edit).toHaveBeenLastCalledWith(7, 1, expect.objectContaining({ revision: 3 }))
  })
  it('提交期间重复点击不发第二次请求，切圈后忽略迟到成功', async () => {
    const props = reactive({ open: true, circleId: 7 })
    const { state, emit } = mount<EditorState>(ActivityEditor, props)
    state.title.value = '约定'
    let finish!: (item: CircleActivity) => void
    mocks.create.mockReturnValueOnce(
      new Promise<CircleActivity>((done) => {
        finish = done
      }),
    )
    const first = state.save()
    await state.save()
    expect(mocks.create).toHaveBeenCalledOnce()
    props.circleId = 8
    await flush()
    finish(activity())
    await first
    expect(emit).not.toHaveBeenCalledWith('saved', expect.anything())
  })
  it('断网后可以返回列表，重新打开仍核对原提交而不是新建第二个', async () => {
    const props = reactive({ open: true, circleId: 7 })
    const { state, emit } = mount<EditorState>(ActivityEditor, props)
    state.title.value = '连接中断的约定'
    mocks.create.mockRejectedValueOnce(new AxiosError('暂时离线'))
    await state.save()
    const original = mocks.create.mock.calls[0]![1]
    await state.close()
    expect(emit).toHaveBeenCalledWith('close')
    props.open = false
    await flush()
    props.open = true
    await flush()
    await state.save()
    expect(mocks.create.mock.calls[1]![1]).toEqual(original)
  })
  it('未保存内容不使用原生 confirm，取消确认继续编辑', async () => {
    const { state, emit } = mount<EditorState>(
      ActivityEditor,
      reactive({ open: true, circleId: 7 }),
    )
    state.title.value = '还没写完'
    mocks.ask.mockResolvedValueOnce(false)
    await state.close()
    expect(mocks.ask).toHaveBeenCalled()
    expect(emit).not.toHaveBeenCalledWith('close')
  })
})

type DetailState = {
  item: Ref<CircleActivity | undefined>
  responseTab: Ref<ActivityResponse>
  participants: Ref<ActivityParticipant[]>
  participantError: Ref<string>
  participantCursor: Ref<number | undefined>
  stale: Ref<boolean>
  load: () => Promise<void>
  loadParticipants: (more?: boolean) => Promise<void>
  action: (run: (item: CircleActivity) => Promise<CircleActivity>) => Promise<void>
  writeMemory: () => Promise<void>
}
describe('活动详情的权限与回忆', () => {
  it('详情切换隔离迟到结果和旧报名名单', async () => {
    const props = reactive({ circleId: 7, activityId: 1 })
    const { state } = mount<DetailState>(ActivityDetail, props)
    await flush()
    let finish!: (item: CircleActivity) => void
    mocks.detail.mockReturnValueOnce(
      new Promise<CircleActivity>((done) => {
        finish = done
      }),
    )
    const old = state.load()
    props.activityId = 2
    mocks.detail.mockResolvedValueOnce(activity(2))
    await flush()
    finish(activity(1))
    await old
    expect(state.item.value?.id).toBe(2)
  })
  it('报名更新直接展示后端状态，不等页面刷新', async () => {
    const { state } = mount<DetailState>(ActivityDetail, reactive({ circleId: 7, activityId: 1 }))
    await flush()
    const updated = { ...activity(), myResponse: 'GOING' as const, goingCount: 1 }
    mocks.respond.mockResolvedValueOnce(updated)
    await state.action((current) => mocks.respond(7, current.id, 'GOING'))
    expect(state.item.value?.myResponse).toBe('GOING')
    expect(state.item.value?.goingCount).toBe(1)
  })
  it('名单翻页失败保留名单，重试同游标', async () => {
    const participant = { user: activity().creator, response: 'GOING' as const }
    mocks.participants.mockResolvedValueOnce({ items: [participant], nextCursor: 12 })
    const { state } = mount<DetailState>(ActivityDetail, reactive({ circleId: 7, activityId: 1 }))
    await flush()
    mocks.participants.mockRejectedValueOnce(new Error('名单没打开'))
    await state.loadParticipants(true)
    expect(state.participants.value).toEqual([participant])
    expect(state.participantCursor.value).toBe(12)
    mocks.participants.mockResolvedValueOnce({ items: [participant] })
    await state.loadParticipants(true)
    expect(mocks.participants).toHaveBeenLastCalledWith(7, 1, 'GOING', 12, expect.any(AbortSignal))
    expect(state.participants.value).toHaveLength(1)
  })
  it('退圈后 404 清空详情与名单，不保留可操作状态', async () => {
    const { state } = mount<DetailState>(ActivityDetail, reactive({ circleId: 7, activityId: 1 }))
    await flush()
    await state.action(() => Promise.reject(denied(404)))
    expect(state.item.value).toBeUndefined()
    expect(state.participants.value).toEqual([])
    expect(state.stale.value).toBe(true)
  })
  it('结束后向服务端要预填，打开的是新 MEMORY 不是编辑旧记录', async () => {
    mocks.detail.mockResolvedValueOnce({
      ...activity(),
      phase: 'FINISHED',
      canRespond: false,
      canWriteMemory: true,
    })
    const template = { circleId: 7, title: '小聚', occurredOn: '2026-11-25', location: '河边' }
    mocks.memory.mockResolvedValueOnce(template)
    const { state, emit } = mount<DetailState>(
      ActivityDetail,
      reactive({ circleId: 7, activityId: 1 }),
    )
    await flush()
    await state.writeMemory()
    expect(mocks.memory).toHaveBeenCalledWith(7, 1)
    expect(emit).toHaveBeenCalledWith('close')
    expect(mocks.openComposer).toHaveBeenCalledWith('MEMORY', 7, template)
  })
  it('回忆预填晚到不能在已经换圈后打开', async () => {
    mocks.detail.mockResolvedValueOnce({ ...activity(), phase: 'FINISHED', canWriteMemory: true })
    const props = reactive({ circleId: 7, activityId: 1 })
    const { state } = mount<DetailState>(ActivityDetail, props)
    await flush()
    let finish!: (data: unknown) => void
    mocks.memory.mockReturnValueOnce(
      new Promise((done) => {
        finish = done
      }),
    )
    const pending = state.writeMemory()
    props.circleId = 8
    props.activityId = 2
    await flush()
    finish({ circleId: 7, title: '旧圈活动', occurredOn: '2024-01-01', location: '' })
    await pending
    expect(mocks.openComposer).not.toHaveBeenCalled()
  })
})
