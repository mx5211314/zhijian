import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError, AxiosHeaders } from 'axios'
import { createRenderer, h, nextTick, reactive, ssrContextKey, type Ref } from 'vue'
import JoinRequestsView from './JoinRequestsView.vue'
import type { JoinRequest, JoinRequestPage } from '../types'

const mocks = vi.hoisted(() => ({
  route: {} as { params: { id?: string }; query: { request?: string } },
  mine: vi.fn(),
  managed: vi.fn(),
  detail: vi.fn(),
  managedDetail: vi.fn(),
  circle: vi.fn(),
  read: vi.fn(),
  decide: vi.fn(),
  summary: vi.fn(),
  changed: vi.fn(),
  ask: vi.fn(),
}))
vi.mock('vue-router', () => ({ useRoute: () => mocks.route }))
vi.mock('../lib/api', () => ({
  api: {
    joinRequests: mocks.mine,
    circleJoinRequests: mocks.managed,
    joinRequest: mocks.detail,
    circleJoinRequest: mocks.managedDetail,
    circle: mocks.circle,
    readJoin: mocks.read,
    decideJoin: mocks.decide,
  },
  errorMessage: (error: Error) => error.message,
}))
vi.mock('../stores/join-requests', () => ({ useJoinRequestStore: () => ({ load: mocks.summary }) }))
vi.mock('../stores/confirmation', () => ({ useConfirmationStore: () => ({ ask: mocks.ask }) }))
vi.mock('../stores/space', () => ({ useSpaceStore: () => ({ changed: mocks.changed }) }))
vi.mock('../components/BaseModal.vue', () => ({ default: {} }))

type State = {
  items: Ref<JoinRequest[]>
  cursor: Ref<number | null>
  error: Ref<string>
  actionError: Ref<string>
  filter: Ref<'PENDING' | 'HISTORY'>
  retryMore: Ref<boolean>
  load: (more?: boolean) => Promise<void>
  decide: (row: JoinRequest, action: 'APPROVE' | 'REJECT') => Promise<void>
}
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
function setup() {
  let state!: State
  const app = renderer.createApp({
    setup() {
      state = JoinRequestsView.setup!({}, { expose: () => {} } as never) as unknown as State
      return () => h('div')
    },
  })
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount({})
  unmounts.push(() => app.unmount())
  return state
}
function row(id: number): JoinRequest {
  return {
    id,
    circleId: 7,
    circleName: '朋友们',
    applicant: { id: 2, username: 'xin', displayName: 'Xin', avatarColor: 'sage' },
    message: '我是 Xin',
    status: 'PENDING',
    reviewNote: '',
    createdAt: '2026-11-23T06:00:00Z',
    resolvedAt: null,
    expiresAt: '2026-11-30T06:00:00Z',
    currentMember: false,
    read: true,
  }
}
function page(ids: number[], nextCursor: number | null = null): JoinRequestPage {
  return { items: ids.map(row), nextCursor }
}
async function flush() {
  for (let index = 0; index < 8; index++) {
    await Promise.resolve()
    await nextTick()
  }
}
beforeEach(() => {
  vi.resetAllMocks()
  mocks.route = reactive({ params: {}, query: {} })
  mocks.mine.mockResolvedValue(page([]))
  mocks.managed.mockResolvedValue(page([]))
  mocks.circle.mockResolvedValue({ id: 7, name: '朋友们', status: 'ACTIVE' })
  mocks.ask.mockResolvedValue(true)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  unmounts.splice(0).forEach((unmount) => unmount())
  vi.restoreAllMocks()
})
describe('入圈申请加载与审核', () => {
  it('管理通知可以定位首批之外的申请，使用圈子管理详情接口', async () => {
    mocks.route.params.id = '7'
    mocks.route.query.request = '1'
    mocks.managed.mockResolvedValue(page([22, 21], 21))
    mocks.managedDetail.mockResolvedValue(row(1))
    const state = setup()
    await flush()
    expect(mocks.managedDetail).toHaveBeenCalledExactlyOnceWith(7, 1)
    expect(mocks.detail).not.toHaveBeenCalled()
    expect(state.items.value.map(item => item.id)).toEqual([1, 22, 21])
    expect(state.cursor.value).toBe(21)
  })
  it('本人通知仍使用本人详情接口，管理列表已有目标不重复取详情', async () => {
    mocks.route.query.request = '1'
    mocks.detail.mockResolvedValue(row(1))
    const state = setup()
    await flush()
    expect(mocks.detail).toHaveBeenCalledExactlyOnceWith(1)
    expect(mocks.managedDetail).not.toHaveBeenCalled()
    mocks.route.params.id = '7'
    mocks.managed.mockResolvedValue(page([1]))
    await flush()
    expect(state.items.value.map(item => item.id)).toEqual([1])
    expect(mocks.managedDetail).not.toHaveBeenCalled()
  })
  it('下一页失败保留原页和游标，重试去重', async () => {
    mocks.mine.mockResolvedValueOnce(page([3], 2))
    const state = setup()
    await flush()
    mocks.mine.mockRejectedValueOnce(new Error('下一页断网'))
    await state.load(true)
    expect(state.items.value.map((item) => item.id)).toEqual([3])
    expect(state.cursor.value).toBe(2)
    expect(state.retryMore.value).toBe(true)
    mocks.mine.mockResolvedValueOnce(page([3, 1]))
    await state.load(state.retryMore.value)
    expect(mocks.mine).toHaveBeenLastCalledWith(2)
    expect(state.items.value.map((item) => item.id)).toEqual([3, 1])
  })
  it('切圈后的迟到响应不能覆盖新圈申请', async () => {
    mocks.route.params.id = '7'
    let finish!: (value: JoinRequestPage) => void
    mocks.managed.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    const state = setup()
    await flush()
    mocks.managed.mockResolvedValueOnce(page([8]))
    mocks.route.params.id = '8'
    await flush()
    finish(page([7]))
    await flush()
    expect(state.items.value.map((item) => item.id)).toEqual([8])
  })
  it('失去管理权限后清空旧申请资料，断网仍保留供重试', async () => {
    mocks.route.params.id = '7'
    mocks.managed.mockResolvedValueOnce(page([1]))
    const state = setup()
    await flush()
    mocks.managed.mockRejectedValueOnce(new Error('断网'))
    await state.load()
    expect(state.items.value).toHaveLength(1)
    mocks.managed.mockRejectedValueOnce(
      new AxiosError('已失去管理权限', undefined, undefined, undefined, {
        status: 403,
        data: {},
        statusText: '',
        headers: {},
        config: { headers: new AxiosHeaders() },
      }),
    )
    await state.load()
    expect(state.items.value).toEqual([])
  })
  it('直接打开本人列表也标记看到的处理结果，待审不标，已读失败可重试', async () => {
    const done = { ...row(1), status: 'APPROVED' as const, read: false, currentMember: true }
    mocks.mine.mockResolvedValue({ items: [done, row(2)], nextCursor: null })
    mocks.read.mockRejectedValueOnce(new Error('已读失败'))
    const state = setup()
    await flush()
    expect(mocks.read).toHaveBeenCalledExactlyOnceWith(1)
    expect(state.actionError.value).toContain('已读状态暂未保存')
    expect(state.items.value).toHaveLength(2)
    await state.load()
    expect(state.actionError.value).toBe('')
    expect(state.items.value[0]!.read).toBe(true)
    expect(mocks.summary).toHaveBeenCalled()
  })
  it('确认过程中切换圈子会取消旧审批请求', async () => {
    mocks.route.params.id = '7'
    const state = setup()
    await flush()
    let finish!: (value: boolean) => void
    mocks.ask.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    const pending = state.decide(row(1), 'APPROVE')
    mocks.route.params.id = '8'
    await flush()
    finish(true)
    await pending
    expect(mocks.decide).not.toHaveBeenCalled()
  })
})
