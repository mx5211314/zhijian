import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRenderer, h, nextTick, ssrContextKey, type Ref } from 'vue'
import PersonalExportView from './PersonalExportView.vue'
import type { ExportConsent, ExportConsentPage } from '../lib/memory-books'

const mocks = vi.hoisted(() => ({ circles: vi.fn(), consents: vi.fn(), consent: vi.fn() }))
vi.mock('../lib/api', () => ({
  api: { circles: mocks.circles },
  errorMessage: (cause: Error) => cause.message,
}))
vi.mock('../lib/memory-books', () => ({ memoryBooks: mocks }))
vi.mock('../components/DatePicker.vue', () => ({ default: {} }))

type State = {
  consents: Ref<ExportConsent[]>
  consentCursor: Ref<number | undefined>
  consentLoading: Ref<boolean>
  error: Ref<string>
  feedback: Ref<string>
  loading: Ref<boolean>
  load: () => Promise<void>
  moreConsents: () => Promise<void>
  setConsent: (source: ExportConsent, allowed: boolean) => Promise<void>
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
      state = PersonalExportView.setup!({}, { expose: () => {} } as never) as unknown as State
      return () => h('div')
    },
  })
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount({})
  unmounts.push(() => app.unmount())
  return state
}
function consent(id: number): ExportConsent {
  return {
    contributionId: id,
    postId: 1,
    body: '我写的补充',
    revision: 1,
    allowed: false,
    available: true,
    canGrant: true,
    canRevoke: false,
  }
}
function page(ids: number[], nextCursor?: number): ExportConsentPage {
  return { items: ids.map(consent), nextCursor }
}
async function flush() {
  await Promise.resolve()
  await Promise.resolve()
  await nextTick()
}
beforeEach(() => {
  vi.resetAllMocks()
  mocks.circles.mockResolvedValue([])
  mocks.consents.mockResolvedValue(page([]))
  mocks.consent.mockResolvedValue(undefined)
})
afterEach(() => {
  unmounts.splice(0).forEach((unmount) => unmount())
})

describe('个人导出授权管理', () => {
  it('分页失败保留旧列表和游标，重试后去重合并', async () => {
    mocks.consents.mockResolvedValueOnce(page([3, 2], 2))
    const state = setup()
    await flush()
    mocks.consents.mockRejectedValueOnce(new Error('下一页失败'))
    await state.moreConsents()
    expect(state.consents.value.map((source) => source.contributionId)).toEqual([3, 2])
    expect(state.consentCursor.value).toBe(2)
    expect(state.consentLoading.value).toBe(false)
    mocks.consents.mockResolvedValueOnce(page([2, 1]))
    await state.moreConsents()
    expect(mocks.consents).toHaveBeenLastCalledWith(2)
    expect(state.consents.value.map((source) => source.contributionId)).toEqual([3, 2, 1])
    expect(state.consentCursor.value).toBeUndefined()
  })
  it('不可读的旧授权可直接撤回，不会意外重新授予', async () => {
    const state = setup()
    await flush()
    const source = { ...consent(9), available: false, canGrant: false, canRevoke: true, body: '' }
    await state.setConsent(source, true)
    expect(mocks.consent).not.toHaveBeenCalled()
    await state.setConsent(source, false)
    expect(mocks.consent).toHaveBeenCalledWith(source, false)
    expect(state.feedback.value).toContain('已撤回')
  })
  it('初次加载失败结束加载状态，并可重新加载', async () => {
    mocks.consents.mockRejectedValueOnce(new Error('授权读取失败'))
    const state = setup()
    await flush()
    expect(state.loading.value).toBe(false)
    expect(state.error.value).toBe('授权读取失败')
    mocks.consents.mockResolvedValueOnce(page([1]))
    await state.load()
    expect(state.error.value).toBe('')
    expect(state.consents.value).toHaveLength(1)
  })
  it('卸载后的分页响应不会改写列表', async () => {
    mocks.consents.mockResolvedValueOnce(page([3], 3))
    const state = setup()
    await flush()
    let resolve!: (value: ExportConsentPage) => void
    mocks.consents.mockReturnValueOnce(
      new Promise<ExportConsentPage>((done) => {
        resolve = done
      }),
    )
    const pending = state.moreConsents()
    unmounts.pop()!()
    resolve(page([2]))
    await pending
    expect(state.consents.value.map((source) => source.contributionId)).toEqual([3])
  })
})
