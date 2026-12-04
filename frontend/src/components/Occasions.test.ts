import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRenderer, h, nextTick, reactive, ssrContextKey, type Ref } from 'vue'
import axios from 'axios'
import Reminder from './OccasionReminder.vue'
import Editor from './AnniversaryEditorModal.vue'
import Anniversaries from './CircleAnniversaries.vue'
import type { CircleAnniversary } from '../types'
const mocks = vi.hoisted(() => ({
  reminder: vi.fn(),
  calendar: vi.fn(),
  list: vi.fn(),
  detail: vi.fn(),
  create: vi.fn(),
  edit: vi.fn(),
  memories: vi.fn(),
  ask: vi.fn(),
  saveCalendar: vi.fn(),
}))
vi.mock('../lib/api', () => ({
  api: {
    occasionReminder: mocks.reminder,
    occasionCalendar: mocks.calendar,
    anniversaries: mocks.list,
    anniversary: mocks.detail,
    createAnniversary: mocks.create,
    editAnniversary: mocks.edit,
    anniversaryMemories: mocks.memories,
  },
  errorMessage: (e: Error) => e.message,
}))
vi.mock('../stores/confirmation', () => ({ useConfirmationStore: () => ({ ask: mocks.ask }) }))
vi.mock('../stores/space', () => ({ useSpaceStore: () => ({ refreshKey: 0 }) }))
vi.mock('../lib/occasion', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  saveCalendar: mocks.saveCalendar,
}))
vi.mock('./BaseModal.vue', () => ({ default: {} }))
vi.mock('./DatePicker.vue', () => ({ default: {} }))
const unmounts: (() => void)[] = []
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
function mount<T>(
  component: typeof Reminder | typeof Editor | typeof Anniversaries,
  props: Record<string, unknown>,
) {
  let state!: T
  const emit = vi.fn()
  const app = renderer.createApp({
    setup() {
      state = component.setup!(props as never, { expose() {}, emit } as never) as T
      return () => h('div')
    },
  })
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount({})
  unmounts.push(() => app.unmount())
  return { state, emit }
}
function item(id = 1): CircleAnniversary {
  return {
    id,
    circleId: 7,
    creator: { id: 1, username: 'owner', displayName: '发起人', bio: '', avatarColor: 'sage' },
    title: '初次旅行',
    description: '',
    occurredOn: '2020-06-01',
    nextDate: '2027-06-01',
    daysUntil: 187,
    years: 7,
    revision: 0,
    canManage: true,
    reminder: { enabled: false, minutesBefore: 1440 },
  }
}
async function flush() {
  for (let i = 0; i < 5; i++) await nextTick()
}
beforeEach(() => {
  vi.resetAllMocks()
  mocks.list.mockResolvedValue([item()])
  mocks.detail.mockResolvedValue(item())
  mocks.memories.mockResolvedValue({ items: [] })
  mocks.create.mockResolvedValue(item())
  mocks.reminder.mockResolvedValue({ enabled: true, minutesBefore: 1440 })
  mocks.ask.mockResolvedValue(true)
})
afterEach(() => {
  while (unmounts.length) unmounts.pop()!()
})
describe('纪念日编辑', () => {
  it('创建失败后保留原内容和幂等键，不重复创建', async () => {
    const { state, emit } = mount<{
      title: Ref<string>
      date: Ref<string>
      error: Ref<string>
      save(): Promise<void>
    }>(Editor, reactive({ open: true, circleId: 7 }))
    state.title.value = '第一次旅行'
    state.date.value = '2020-02-29'
    mocks.create.mockRejectedValueOnce(new axios.AxiosError('连接中断'))
    await state.save()
    const original = mocks.create.mock.calls[0]![1]
    expect(original.occurredOn).toBe('2020-02-29')
    state.title.value = '强制改变未确认表单'
    await state.save()
    expect(mocks.create.mock.calls[1]![1]).toEqual(original)
    expect(emit).toHaveBeenCalledWith('saved', expect.objectContaining({ id: 1 }))
  })
  it('空名称不提交，切圈后迟到的创建不能打开旧圈详情', async () => {
    const props = reactive({ open: true, circleId: 7 })
    const { state, emit } = mount<{
      title: Ref<string>
      error: Ref<string>
      save(): Promise<void>
    }>(Editor, props)
    await state.save()
    expect(mocks.create).not.toHaveBeenCalled()
    expect(state.error.value).toContain('名称')
    let finish!: (value: CircleAnniversary) => void
    mocks.create.mockReturnValueOnce(
      new Promise((done) => {
        finish = done
      }),
    )
    state.title.value = '相识'
    const pending = state.save()
    props.circleId = 8
    await flush()
    finish(item())
    await pending
    expect(emit).not.toHaveBeenCalledWith('saved', expect.anything())
  })
})
describe('个人提醒与日历', () => {
  it('开关立即请求，等待期间展示原值并禁止重复，失败不会留下开启状态', async () => {
    const { state, emit } = mount<{
      enabled: Ref<boolean>; busy: Ref<boolean>; saving: Ref<boolean>; error: Ref<string>
      changeEnabled(event: Event): void
    }>(Reminder, reactive({ circleId: 7, kind: 'activities', targetId: 1 }))
    let reject!: (error: Error) => void
    mocks.reminder.mockReturnValueOnce(new Promise((_resolve, fail) => { reject = fail }))
    const input = { checked: true }
    state.changeEnabled({ target: input } as unknown as Event)
    expect(input.checked).toBe(false)
    expect(state.enabled.value).toBe(false)
    expect(state.saving.value).toBe(true)
    state.changeEnabled({ target: { checked: true } } as unknown as Event)
    expect(mocks.reminder).toHaveBeenCalledTimes(1)
    reject(new Error('网络错误'))
    await flush()
    expect(state.busy.value).toBe(false)
    expect(state.error.value).toContain('提醒保存未确认')
    expect(state.enabled.value).toBe(false)
    expect(emit).not.toHaveBeenCalled()
  })
  it('提前时间失败保留已保存值，切目标后迟到请求不写回', async () => {
    const props = reactive({ circleId: 7, kind: 'activities' as const, targetId: 1, reminder: { enabled: true, minutesBefore: 60 } })
    const { state, emit } = mount<{ minutes: Ref<number>; feedback: Ref<string>; changeMinutes(event: Event): void; save(value: { enabled: boolean; minutesBefore: number }): Promise<void> }>(Reminder, props)
    mocks.reminder.mockRejectedValueOnce(new Error('服务暂不可用'))
    const select = { value: '1440' }
    state.changeMinutes({ target: select } as unknown as Event)
    expect(select.value).toBe('60')
    await flush()
    expect(state.minutes.value).toBe(60)
    let finish!: (value: unknown) => void
    mocks.reminder.mockReturnValueOnce(new Promise(done => { finish = done }))
    const pending = state.save({ enabled: false, minutesBefore: 60 })
    props.targetId = 2
    await flush()
    finish({ enabled: false, minutesBefore: 60 })
    await pending
    expect(emit).not.toHaveBeenCalled()
    expect(state.feedback.value).toBe('')
  })
  it('父组件回写已保存的提醒后保留反馈，切换事项清空反馈', async () => {
    const props = reactive({
      circleId: 7,
      kind: 'anniversaries' as const,
      targetId: 1,
      reminder: { enabled: false, minutesBefore: 1440 },
    })
    const { state, emit } = mount<{
      enabled: Ref<boolean>
      feedback: Ref<string>
      busy: Ref<boolean>
      saving: Ref<boolean>
      minutes: Ref<number>
      save(): Promise<void>
    }>(Reminder, props)
    emit.mockImplementation((event, value) => {
      if (event === 'saved') props.reminder = value
    })
    state.enabled.value = true
    await state.save()
    await flush()
    expect(state.feedback.value).toBe('个人提醒已保存')
    expect(state.busy.value).toBe(false)
    expect(state.saving.value).toBe(false)
    expect(state.enabled.value).toBe(props.reminder.enabled)
    expect(state.minutes.value).toBe(props.reminder.minutesBefore)
    props.targetId = 2
    await flush()
    expect(state.feedback.value).toBe('')
  })
  it('保存只改变本人的偏好，切目标清理旧状态', async () => {
    const props = reactive({
      circleId: 7,
      kind: 'anniversaries' as const,
      targetId: 1,
      reminder: { enabled: false, minutesBefore: 1440 },
    })
    const { state, emit } = mount<{
      enabled: Ref<boolean>
      minutes: Ref<number>
      save(): Promise<void>
    }>(Reminder, props)
    state.enabled.value = true
    state.minutes.value = 10080
    await state.save()
    expect(mocks.reminder).toHaveBeenCalledWith(7, 'anniversaries', 1, {
      enabled: true,
      minutesBefore: 10080,
    })
    expect(emit).toHaveBeenCalledWith('saved', expect.anything())
    props.targetId = 2
    await flush()
    expect(state.enabled.value).toBe(false)
    expect(state.minutes.value).toBe(1440)
  })
  it('导出必须等待服务端鉴权成功，失败不生成假日历', async () => {
    const { state } = mount<{ error: Ref<string>; calendar(): Promise<void> }>(
      Reminder,
      reactive({ circleId: 7, kind: 'activities', targetId: 1 }),
    )
    mocks.calendar.mockRejectedValueOnce(new Error('无权限'))
    await state.calendar()
    expect(mocks.saveCalendar).not.toHaveBeenCalled()
    expect(state.error.value).toBe('无权限')
    const blob = new Blob(['BEGIN:VCALENDAR'])
    mocks.calendar.mockResolvedValueOnce(blob)
    await state.calendar()
    expect(mocks.saveCalendar).toHaveBeenCalledWith(blob, 'activities-1.ics')
  })
})
describe('当天历史记录', () => {
  it('翻页失败保留原游标，重试合并去重', async () => {
    const { state } = mount<{
      open(id: number): Promise<void>
      loadMemories(more?: boolean): Promise<void>
      memories: Ref<{ id: number }[]>
      cursor: Ref<number>
      retryMore: Ref<boolean>
    }>(Anniversaries, reactive({ circleId: 7, archived: false }))
    mocks.memories.mockResolvedValueOnce({ items: [{ id: 9 }], nextCursor: 9 })
    await state.open(1)
    await flush()
    mocks.memories.mockRejectedValueOnce(new Error('网络错误'))
    await state.loadMemories(true)
    expect(state.memories.value).toEqual([{ id: 9 }])
    expect(state.cursor.value).toBe(9)
    expect(state.retryMore.value).toBe(true)
    mocks.memories.mockResolvedValueOnce({ items: [{ id: 9 }, { id: 8 }] })
    await state.loadMemories(true)
    expect(state.memories.value.map((p) => p.id)).toEqual([9, 8])
  })
  it('切换纪念日后，旧历史请求不覆盖新的记录', async () => {
    const { state } = mount<{ open(id: number): Promise<void>; memories: Ref<{ id: number }[]> }>(
      Anniversaries,
      reactive({ circleId: 7, archived: false }),
    )
    let finish!: (value: unknown) => void
    mocks.memories.mockReturnValueOnce(
      new Promise((done) => {
        finish = done
      }),
    )
    await state.open(1)
    mocks.detail.mockResolvedValueOnce(item(2))
    mocks.memories.mockResolvedValueOnce({ items: [{ id: 20 }] })
    await state.open(2)
    await flush()
    finish({ items: [{ id: 10 }] })
    await flush()
    expect(state.memories.value.map((p) => p.id)).toEqual([20])
  })
})
