import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createRenderer, h, nextTick, reactive, ssrContextKey, type Ref } from 'vue'
import WritingStatus from './WritingStatus.vue'
import { updateReady, pwaError } from '../lib/pwa'
import type { LocalDraft } from '../lib/local-drafts'

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  owner: vi.fn(),
  refresh: vi.fn(),
  space: {} as { composer: boolean; reset: ReturnType<typeof vi.fn> },
  auth: {} as { user: { id: number } | null; contentHidden: boolean },
}))
vi.mock('../stores/space', () => ({ useSpaceStore: () => mocks.space }))
vi.mock('../stores/auth', () => ({ useAuthStore: () => mocks.auth }))
vi.mock('../lib/local-drafts', () => ({
  listLocalDrafts: mocks.list,
  writingOwner: mocks.owner,
  needsSync: (draft: LocalDraft) => draft.dirty,
  localDraftView: (draft: LocalDraft) => draft,
  LOCAL_DRAFT_EVENT: 'drafts-changed',
  LOCAL_LOGOUT_EVENT: 'local-logout',
}))
vi.mock('../lib/pwa', async () => {
  const { ref } = await import('vue')
  return {
    refreshApplication: mocks.refresh,
    updateReady: ref(false),
    offlineReady: ref(false),
    pwaError: ref(''),
  }
})
type State = {
  states: Ref<string[]>
  visibleStates: Ref<string[]>
  expanded: Ref<boolean>
  online: Ref<boolean>
  drafts: Ref<LocalDraft[]>
  refreshing: Ref<boolean>
  refresh: () => Promise<void>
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
async function settle() {
  for (let i = 0; i < 8; i++) {
    await Promise.resolve()
    await nextTick()
  }
}
function setup() {
  let state!: State
  const app = renderer.createApp({
    setup() {
      state = WritingStatus.setup!({ inline: false }, { expose: () => {} } as never) as unknown as State
      return () => h('div')
    },
  })
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount({})
  unmounts.push(() => app.unmount())
  return state
}
beforeEach(() => {
  vi.resetAllMocks()
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('navigator', { onLine: true })
  mocks.space = reactive({ composer: false, reset: vi.fn() })
  mocks.auth = reactive({ user: { id: 1 }, contentHidden: false })
  mocks.owner.mockReturnValue({ id: 1, grant: 'test' })
  mocks.list.mockResolvedValue([])
  mocks.refresh.mockResolvedValue(undefined)
  updateReady.value = false
  pwaError.value = ''
})
afterEach(() => {
  unmounts.splice(0).forEach((unmount) => unmount())
  vi.unstubAllGlobals()
})

it('同时出现时按优先级显示一项，状态变化自动收起，编辑中不重复恢复入口', async () => {
  const state = setup()
  await settle()
  state.drafts.value = [{ dirty: true } as LocalDraft]
  state.online.value = false
  updateReady.value = true
  await settle()
  expect(state.states.value).toEqual(['offline', 'drafts', 'update'])
  expect(state.visibleStates.value).toEqual(['offline'])
  state.expanded.value = true
  expect(state.visibleStates.value).toEqual(['offline', 'drafts', 'update'])
  pwaError.value = '离线资源未准备好'
  await settle()
  expect(state.expanded.value).toBe(false)
  expect(state.visibleStates.value).toEqual(['error'])
  mocks.space.composer = true
  expect(state.states.value).toEqual(['error', 'offline', 'update'])
  pwaError.value = ''
  updateReady.value = false
  state.online.value = true
  expect(state.states.value).toEqual([])
})

it('仅刷新错误也保持可见，重试不重复执行且成功清除错误', async () => {
  const state = setup()
  mocks.refresh.mockRejectedValueOnce(new Error('保存草稿失败'))
  await state.refresh()
  expect(state.visibleStates.value).toEqual(['error'])
  let done!: () => void
  mocks.refresh.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        done = resolve
      }),
  )
  const pending = state.refresh()
  await state.refresh()
  expect(mocks.refresh).toHaveBeenCalledTimes(2)
  expect(state.refreshing.value).toBe(true)
  done()
  await pending
  expect(state.states.value).toEqual([])
  expect(state.refreshing.value).toBe(false)
  state.online.value = false
  await state.refresh()
  expect(mocks.refresh).toHaveBeenCalledTimes(2)
})

it('跨标签退出后丢弃迟到的草稿读取并移除监听', async () => {
  let done!: (drafts: LocalDraft[]) => void
  mocks.list.mockImplementationOnce(
    () =>
      new Promise<LocalDraft[]>((resolve) => {
        done = resolve
      }),
  )
  const state = setup()
  mocks.owner.mockReturnValue(undefined)
  window.dispatchEvent(Object.assign(new Event('storage'), { key: null }))
  done([{ dirty: true } as LocalDraft])
  await settle()
  expect(mocks.auth.contentHidden).toBe(true)
  expect(mocks.space.reset).toHaveBeenCalledOnce()
  expect(state.drafts.value).toEqual([])
  unmounts.pop()!()
  window.dispatchEvent(new Event('drafts-changed'))
  expect(mocks.list).toHaveBeenCalledOnce()
})
