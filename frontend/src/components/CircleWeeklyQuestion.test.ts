import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AxiosError, AxiosHeaders } from 'axios'
import { createRenderer, h, nextTick, reactive, ssrContextKey, type Ref } from 'vue'
import CircleWeeklyQuestion from './CircleWeeklyQuestion.vue'
import type { HabitDetail } from '../lib/common-habits'
import { allowEditorNavigation } from '../lib/unsaved-changes'

const mocks = vi.hoisted(() => ({
  weekly: vi.fn(),
  save: vi.fn(),
  auth: { user: { id: 1 } as { id: number } | null, contentHidden: false },
}))
vi.mock('../lib/common-habits', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/common-habits')>()),
  commonHabits: mocks,
}))
vi.mock('../lib/api', () => ({ errorMessage: (cause: Error) => cause.message }))
vi.mock('../lib/list-loading', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/list-loading')>()),
  afterListPaint: async () => {},
}))
vi.mock('../stores/auth', () => ({ useAuthStore: () => reactive(mocks.auth) }))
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
type State = {
  detail: Ref<HabitDetail | undefined>
  content: Ref<string>
  visibility: Ref<string>
  dirty: Ref<boolean>
  loading: Ref<boolean>
  error: Ref<string>
  conflict: Ref<boolean>
  editing: Ref<boolean>
  load(keepDraft?: boolean): Promise<void>
  save(): Promise<void>
}
const unmounts: (() => void)[] = []
function mount() {
  const props = reactive({ circleId: 1, refreshKey: 0, archived: false })
  const emit = vi.fn()
  let state!: State
  const app = renderer.createApp({
    setup() {
      state = CircleWeeklyQuestion.setup!(
        props as never,
        { expose() {}, emit } as never,
      ) as unknown as State
      return () => h('div')
    },
  })
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount({})
  unmounts.push(() => app.unmount())
  return { props, state, emit }
}
function detail(circleId = 1, content?: string, revision = 1): HabitDetail {
  return {
    habit: {
      id: circleId * 10,
      circleId,
      kind: 'WEEKLY',
      title: '本周问题',
      prompt: '最近想起什么？',
      visibility: 'CIRCLE',
      startDate: '2026-11-30',
      endDate: '2026-12-06',
      status: 'ACTIVE',
      revision: 0,
      canManage: true,
      canWrite: true,
      finishedAt: null,
    },
    myEntries: content
      ? [
          {
            id: 11,
            authorId: 1,
            authorName: '我',
            entryDate: '2026-11-30',
            content,
            visibility: 'SELF',
            skipped: false,
            mine: true,
            revision,
          },
        ]
      : [],
    entries: [],
    nextCursor: null,
    sharedRecap: null,
    personalRecap: null,
    today: '2026-12-05',
  }
}
async function flush() {
  for (let i = 0; i < 8; i++) await nextTick()
}
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((yes) => {
    resolve = yes
  })
  return { resolve, promise }
}
beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() })
  mocks.auth.user = { id: 1 }
  mocks.auth.contentHidden = false
  mocks.weekly.mockResolvedValue({ question: detail() })
})
afterEach(() => {
  unmounts.splice(0).forEach((fn) => fn())
  vi.unstubAllGlobals()
})

it('使用周一日期、私密默认与本人版本保存；失败和离开确认保留文字', async () => {
  const { state } = mount()
  await flush()
  expect(state.visibility.value).toBe('SELF')
  state.content.value = '想起一起走过的路'
  const ask = vi.fn().mockResolvedValue(false)
  expect(await allowEditorNavigation(ask)).toBe(false)
  mocks.save.mockRejectedValueOnce(new Error('暂时断网'))
  await state.save()
  expect(state.content.value).toBe('想起一起走过的路')
  expect(state.dirty.value).toBe(true)
  mocks.save.mockResolvedValue(detail(1, '想起一起走过的路'))
  await state.save()
  expect(mocks.save).toHaveBeenLastCalledWith(1, 10, '2026-11-30', {
    revision: 0,
    content: '想起一起走过的路',
    visibility: 'SELF',
    skipped: false,
  })
  expect(state.dirty.value).toBe(false)
  expect(state.editing.value).toBe(false)
})

it('旧圈子请求晚到不覆盖新圈子，账号退出立即清空私密文字', async () => {
  const old = deferred<{ question: HabitDetail }>()
  mocks.weekly.mockReturnValueOnce(old.promise).mockResolvedValueOnce({ question: detail(2) })
  const { state, props } = mount()
  await flush()
  props.circleId = 2
  await flush()
  expect(state.detail.value?.habit.circleId).toBe(2)
  old.resolve({ question: detail(1, '上一个圈子的私密回答') })
  await flush()
  expect(state.detail.value?.habit.circleId).toBe(2)
  state.content.value = '尚未保存的私密文字'
  reactive(mocks.auth).contentHidden = true
  await flush()
  expect(state.detail.value).toBeUndefined()
  expect(state.content.value).toBe('')
})

it('自动刷新与请求期间输入不重置草稿，冲突需要读取新版本再保存', async () => {
  mocks.weekly.mockResolvedValueOnce({ question: detail(1, '已保存', 1) })
  const { state, props } = mount()
  await flush()
  state.content.value = '正在写'
  props.refreshKey++
  await flush()
  expect(mocks.weekly).toHaveBeenCalledOnce()
  expect(state.content.value).toBe('正在写')
  mocks.save.mockRejectedValueOnce(
    new AxiosError('冲突', 'ERR_BAD_REQUEST', undefined, undefined, {
      status: 409,
      statusText: 'Conflict',
      headers: {},
      config: { headers: new AxiosHeaders() },
      data: {},
    }),
  )
  await state.save()
  expect(state.conflict.value).toBe(true)
  const updated = deferred<{ question: HabitDetail }>()
  mocks.weekly.mockReturnValueOnce(updated.promise)
  const reading = state.load(true)
  await flush()
  state.content.value = '读取期间继续写'
  updated.resolve({ question: detail(1, '另一个页面的版本', 2) })
  await reading
  expect(state.content.value).toBe('读取期间继续写')
  expect(state.conflict.value).toBe(false)
  mocks.save.mockResolvedValue(detail(1, '读取期间继续写', 3))
  await state.save()
  expect(mocks.save).toHaveBeenLastCalledWith(
    1,
    10,
    '2026-11-30',
    expect.objectContaining({ revision: 2, content: '读取期间继续写' }),
  )
})
