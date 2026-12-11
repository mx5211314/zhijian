import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRenderer, h, nextTick, ssrContextKey, type Ref } from 'vue'
import DraftsView from './DraftsView.vue'
import type { Draft } from '../types'

const mocks = vi.hoisted(() => ({
  drafts: vi.fn(),
  draft: vi.fn(),
  deleteDraft: vi.fn(),
  ask: vi.fn(),
  openDraft: vi.fn(),
  message: vi.fn(),
  report: vi.fn(),
  clear: vi.fn(),
}))
vi.mock('../lib/api', () => ({ api: mocks, errorMessage: (cause: Error) => cause.message }))
vi.mock('../stores/space', () => ({ useSpaceStore: () => ({ ...mocks, refreshKey: 0 }) }))
vi.mock('../stores/confirmation', () => ({ useConfirmationStore: () => mocks }))
vi.mock('../composables/use-operation-feedback', () => ({
  useOperationFeedback: () =>
    Object.assign(mocks.report, { capture: () => mocks.report, clear: mocks.clear }),
}))
type State = {
  drafts: Ref<Draft[]>
  load: () => Promise<void>
  open: (draft: Draft) => Promise<unknown>
  remove: (draft: Draft) => Promise<unknown>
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
      state = DraftsView.setup!({ localOnly: false }, { expose: () => {} } as never) as unknown as State
      return () => h('div')
    },
  })
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount({})
  const unmount = () => app.unmount()
  unmounts.push(unmount)
  return { state, unmount }
}
const draft = (id: number, revision = 1) =>
  ({
    id,
    revision,
    title: '待编辑草稿',
    body: '正文',
    images: [],
    kind: 'NOTE',
    visibility: 'SELF',
    circleName: '私密空间',
    canPublish: true,
    timeLabel: '',
    location: '',
    linkUrl: '',
    createdAt: '2026-12-10T00:00:00Z',
    updatedAt: '2026-12-10T00:00:00Z',
  }) as Draft
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}
async function settle() {
  for (let i = 0; i < 8; i++) {
    await Promise.resolve()
    await nextTick()
  }
}
beforeEach(() => {
  vi.resetAllMocks()
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('navigator', { onLine: true })
  mocks.drafts.mockResolvedValue([draft(1), draft(2)])
  mocks.draft.mockResolvedValue(draft(1))
  mocks.deleteDraft.mockResolvedValue(undefined)
  mocks.ask.mockResolvedValue(true)
})
afterEach(() => {
  unmounts.splice(0).forEach((unmount) => unmount())
  vi.unstubAllGlobals()
})

describe('草稿列表的慢请求和删除', () => {
  it('离开草稿页后，迟到详情不再弹出编辑器', async () => {
    const { state, unmount } = setup()
    await settle()
    const pending = deferred<Draft>()
    mocks.draft.mockReturnValueOnce(pending.promise)
    const opening = state.open(draft(1))
    unmount()
    unmounts.pop()
    pending.resolve(draft(1))
    await opening
    expect(mocks.openDraft).not.toHaveBeenCalled()
  })

  it('删除成功后，期间开始的旧列表响应不能让草稿重新出现', async () => {
    const { state } = setup()
    await settle()
    const deleting = deferred<void>()
    mocks.deleteDraft.mockReturnValueOnce(deleting.promise)
    const removal = state.remove(state.drafts.value.find((item) => item.id === 1)!)
    await settle()
    const snapshot = deferred<Draft[]>()
    mocks.drafts.mockReturnValueOnce(snapshot.promise)
    const refreshing = state.load()
    deleting.resolve()
    await removal
    snapshot.resolve([draft(1), draft(2)])
    await refreshing
    expect(state.drafts.value.map((item) => item.id)).toEqual([2])
    expect(mocks.message).toHaveBeenCalledWith('草稿已删除')
  })

  it('删除确认期间离开页面，不再发送删除请求', async () => {
    const { state, unmount } = setup()
    await settle()
    const answer = deferred<boolean>()
    mocks.ask.mockReturnValueOnce(answer.promise)
    const removing = state.remove(state.drafts.value.find((item) => item.id === 1)!)
    unmount()
    unmounts.pop()
    answer.resolve(true)
    await removing
    expect(mocks.deleteDraft).not.toHaveBeenCalled()
  })

  it('确认期间草稿已更新则要求重新查看，取消确认也不写入', async () => {
    const { state } = setup()
    await settle()
    mocks.ask.mockResolvedValueOnce(false)
    await state.remove(state.drafts.value.find((item) => item.id === 1)!)
    expect(mocks.deleteDraft).not.toHaveBeenCalled()
    const answer = deferred<boolean>()
    mocks.ask.mockReturnValueOnce(answer.promise)
    const removing = state.remove(state.drafts.value.find((item) => item.id === 1)!)
    state.drafts.value = [draft(1, 2), draft(2)]
    answer.resolve(true)
    await removing
    expect(mocks.deleteDraft).not.toHaveBeenCalled()
    expect(mocks.message).toHaveBeenCalledWith('草稿已更新，请查看最新内容后重新确认删除。')
    expect(state.drafts.value[0]?.revision).toBe(2)
  })
})
