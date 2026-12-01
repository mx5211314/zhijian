import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRenderer, h, nextTick, reactive, ssrContextKey, type Ref } from 'vue'
import MoodJournalView from './MoodJournalView.vue'
import type { Circle, CircleMoodJournal, JournalShareSettings, MoodJournal } from '../types'

const mocks = vi.hoisted(() => ({
  moodJournals: vi.fn(),
  circleMoodJournals: vi.fn(),
  feed: vi.fn(),
  createMoodJournal: vi.fn(),
  editMoodJournal: vi.fn(),
  deleteMoodJournal: vi.fn(),
  shareMoodJournal: vi.fn(),
  revokeMoodJournalShare: vi.fn(),
  ask: vi.fn(),
  message: vi.fn(),
  route: { query: {}, params: {} },
  space: { circles: [] as Circle[], archivedCircles: [] as Circle[] },
  leave: vi.fn(),
  update: vi.fn(),
}))
vi.mock('../lib/api', () => ({ api: mocks, errorMessage: (error: unknown) => String(error) }))
vi.mock('../stores/space', () => ({
  useSpaceStore: () => ({ ...mocks.space, message: mocks.message }),
}))
vi.mock('../stores/confirmation', () => ({ useConfirmationStore: () => ({ ask: mocks.ask }) }))
vi.mock('vue-router', () => ({
  useRoute: () => mocks.route,
  onBeforeRouteLeave: mocks.leave,
  onBeforeRouteUpdate: mocks.update,
}))

type State = {
  month: Ref<string>
  selectedDate: Ref<string>
  reason: Ref<string>
  dirty: Ref<boolean>
  busy: Ref<boolean>
  ready: Ref<boolean>
  loading: Ref<boolean>
  saving: Ref<boolean>
  error: Ref<string>
  entries: Ref<MoodJournal[]>
  sharedEntries: Ref<CircleMoodJournal[]>
  circles: Ref<Circle[]>
  storiesError: Ref<string>
  current: Ref<MoodJournal | undefined>
  load: (clear?: boolean) => Promise<void>
  save: () => Promise<void>
  selectDay: (date: string) => Promise<void>
  moveMonth: (delta: number) => Promise<void>
  toggleShare: (entry: MoodJournal, circle: Circle) => Promise<void>
  removeEntry: (entry: MoodJournal) => Promise<void>
  changeShareField: (
    entry: MoodJournal,
    circle: Circle,
    field: keyof Omit<JournalShareSettings, 'circleId'>,
    event: Event,
  ) => Promise<void>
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
function setup(circleId?: number) {
  let state!: State
  const app = renderer.createApp({
    setup() {
      state = MoodJournalView.setup!(reactive({ circleId }), {
        expose: () => {},
      } as never) as unknown as State
      return () => h('div')
    },
  })
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount({})
  unmounts.push(() => app.unmount())
  return state
}
async function flush() {
  await Promise.resolve()
  await nextTick()
  await Promise.resolve()
}
function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((done, fail) => {
    resolve = done
    reject = fail
  })
  return { promise, resolve, reject }
}
function journal(overrides: Partial<MoodJournal> = {}): MoodJournal {
  return {
    id: 7,
    entryDate: '2026-11-26',
    mood: 'CALM',
    reason: '已保存的文字',
    activity: '',
    song: '',
    book: '',
    revision: 0,
    createdAt: '',
    updatedAt: '',
    shares: [],
    ...overrides,
  }
}
const circle = { id: 2, name: '朋友', status: 'ACTIVE' } as Circle

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-11-26T04:00:00Z'))
  vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() })
  mocks.space.circles = [circle]
  mocks.space.archivedCircles = []
  mocks.moodJournals.mockResolvedValue([])
  mocks.circleMoodJournals.mockResolvedValue([])
  mocks.feed.mockResolvedValue({ items: [] })
  mocks.ask.mockResolvedValue(false)
})
afterEach(() => {
  unmounts.splice(0).forEach((unmount) => unmount())
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('心情手记的加载、编辑与分享', () => {
  it('初次加载前后都没有虚假的未保存修改', async () => {
    const pending = deferred<MoodJournal[]>()
    mocks.moodJournals.mockReturnValueOnce(pending.promise)
    const state = setup()
    expect(state.dirty.value).toBe(false)
    expect(state.busy.value).toBe(true)
    pending.resolve([])
    await flush()
    expect(state.busy.value).toBe(false)
    expect(state.dirty.value).toBe(false)
  })

  it('过期月份即使没有响应取消信号，也不能覆盖新月份', async () => {
    const old = deferred<MoodJournal[]>()
    mocks.moodJournals.mockReturnValueOnce(old.promise)
    const state = setup()
    const oldSignal = mocks.moodJournals.mock.calls[0][1] as AbortSignal
    mocks.moodJournals.mockResolvedValueOnce([journal({ id: 8, entryDate: '2026-12-01' })])
    await state.moveMonth(1)
    await flush()
    expect(oldSignal.aborted).toBe(true)
    expect(state.entries.value[0].id).toBe(8)
    old.resolve([journal()])
    await flush()
    expect(state.entries.value[0].id).toBe(8)
    expect(state.selectedDate.value).toBe('2026-12-01')
    expect(state.error.value).toBe('')
  })

  it('切换月份清除旧列表；加载失败不允许误建手记', async () => {
    mocks.moodJournals.mockResolvedValueOnce([journal()])
    const state = setup()
    await flush()
    mocks.moodJournals.mockRejectedValueOnce(new Error('加载失败'))
    await state.moveMonth(-1)
    await flush()
    expect(state.entries.value).toEqual([])
    expect(state.ready.value).toBe(false)
    await state.save()
    expect(mocks.createMoodJournal).not.toHaveBeenCalled()
    mocks.moodJournals.mockResolvedValueOnce([])
    await state.load()
    expect(state.busy.value).toBe(false)
  })

  it('圈内只请求圈内投影，切换月份时立即清除旧分享', async () => {
    mocks.circleMoodJournals.mockResolvedValueOnce([
      { entryDate: '2026-11-26', mood: 'CALM', authorName: '朋友' },
    ])
    const state = setup(2)
    await flush()
    expect(mocks.moodJournals).not.toHaveBeenCalled()
    expect(mocks.feed).not.toHaveBeenCalled()
    const pending = deferred<CircleMoodJournal[]>()
    mocks.circleMoodJournals.mockReturnValueOnce(pending.promise)
    await state.moveMonth(-1)
    await nextTick()
    expect(state.sharedEntries.value).toEqual([])
    pending.resolve([])
    await flush()
    await state.save()
    expect(mocks.createMoodJournal).not.toHaveBeenCalled()
  })

  it('未保存时拒绝切日、切月和离开，确认后才切换', async () => {
    const state = setup()
    await flush()
    state.reason.value = '还没保存'
    await state.selectDay('2026-11-25')
    await state.moveMonth(-1)
    const leave = mocks.leave.mock.calls[0][0] as () => Promise<boolean>
    expect(await leave()).toBe(false)
    expect(state.selectedDate.value).toBe('2026-11-26')
    expect(state.reason.value).toBe('还没保存')
    mocks.ask.mockResolvedValueOnce(true)
    await state.selectDay('2026-11-25')
    expect(state.selectedDate.value).toBe('2026-11-25')
    expect(state.dirty.value).toBe(false)
  })

  it('保存期间不能切换或重复提交，成功后以新版本编辑', async () => {
    const state = setup()
    await flush()
    const pending = deferred<MoodJournal>()
    mocks.createMoodJournal.mockReturnValueOnce(pending.promise)
    state.reason.value = '新手记'
    const saving = state.save()
    await state.selectDay('2026-11-25')
    await state.moveMonth(-1)
    await state.save()
    expect(mocks.createMoodJournal).toHaveBeenCalledTimes(1)
    expect(state.selectedDate.value).toBe('2026-11-26')
    pending.resolve(journal({ reason: '新手记' }))
    await saving
    expect(state.dirty.value).toBe(false)
    mocks.editMoodJournal.mockResolvedValueOnce(journal({ revision: 1 }))
    await state.save()
    expect(mocks.editMoodJournal).toHaveBeenCalledWith(7, expect.objectContaining({ revision: 0 }))
  })

  it('分享保存后的心情时默认关闭全部文字授权，并保留草稿', async () => {
    mocks.moodJournals.mockResolvedValueOnce([journal()])
    const state = setup()
    await flush()
    state.reason.value = '尚未保存'
    const settings = {
      circleId: 2,
      includeReason: false,
      includeActivity: false,
      includeSong: false,
      includeBook: false,
    }
    mocks.shareMoodJournal.mockResolvedValueOnce(settings)
    await state.toggleShare(state.current.value!, circle)
    expect(mocks.shareMoodJournal).toHaveBeenCalledWith(7, 2, {
      includeReason: false,
      includeActivity: false,
      includeSong: false,
      includeBook: false,
    })
    expect(state.reason.value).toBe('尚未保存')
    expect(state.dirty.value).toBe(true)
    expect(mocks.editMoodJournal).not.toHaveBeenCalled()
  })

  it('更新分享失败时恢复复选框，成功撤回后移除授权', async () => {
    const share = {
      circleId: 2,
      includeReason: false,
      includeActivity: false,
      includeSong: false,
      includeBook: false,
    }
    mocks.moodJournals.mockResolvedValueOnce([journal({ shares: [share] })])
    const state = setup()
    await flush()
    const checkbox = { checked: true }
    mocks.shareMoodJournal.mockRejectedValueOnce(new Error('授权失败'))
    await state.changeShareField(state.current.value!, circle, 'includeReason', {
      target: checkbox,
    } as unknown as Event)
    expect(checkbox.checked).toBe(false)
    expect(state.current.value!.shares[0].includeReason).toBe(false)
    mocks.revokeMoodJournalShare.mockResolvedValueOnce(undefined)
    await state.toggleShare(state.current.value!, circle)
    expect(state.current.value!.shares).toEqual([])
    expect(state.error.value).toBe('')
  })

  it('归档圈子的既有分享仍可撤回，但不能新增授权', async () => {
    const archived = { ...circle, status: 'ARCHIVED' } as Circle
    mocks.space.circles = [archived]
    mocks.space.archivedCircles = [archived]
    mocks.moodJournals.mockResolvedValueOnce([
      journal({
        shares: [
          {
            circleId: 2,
            includeReason: false,
            includeActivity: false,
            includeSong: false,
            includeBook: false,
          },
        ],
      }),
    ])
    const state = setup()
    await flush()
    expect(state.circles.value).toEqual([archived])
    await state.toggleShare(state.current.value!, archived)
    expect(mocks.revokeMoodJournalShare).toHaveBeenCalledWith(7, 2)
    await state.toggleShare(state.current.value!, archived)
    expect(mocks.shareMoodJournal).not.toHaveBeenCalled()
  })

  it('关联记录加载失败不阻止手记编辑，也不清除已有故事', async () => {
    mocks.moodJournals.mockResolvedValueOnce([journal({ storyPostId: 99 })])
    mocks.feed.mockRejectedValueOnce(new Error('列表失败'))
    const state = setup()
    await flush()
    expect(state.busy.value).toBe(false)
    expect(state.storiesError.value).toContain('暂未加载')
    mocks.editMoodJournal.mockResolvedValueOnce(journal({ storyPostId: 99, revision: 1 }))
    await state.save()
    expect(mocks.editMoodJournal).toHaveBeenCalledWith(
      7,
      expect.objectContaining({ storyPostId: 99 }),
    )
  })
})
