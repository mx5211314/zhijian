import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRenderer, h, nextTick, ref } from 'vue'
import { useInviteStatus } from './use-invite-status'
import type { Invite, InviteSummary } from '../types'

const mocks = vi.hoisted(() => ({ invitations: vi.fn() }))
vi.mock('../lib/api', () => ({ api: mocks, errorMessage: (error: Error) => error.message }))
const invite: Invite = {
  id: 7,
  token: 'test-token',
  circleName: '测试圈子',
  expiresAt: '2030-01-01T00:00:00Z',
  maxUses: 1,
}
const row: InviteSummary = {
  id: 7,
  createdBy: 1,
  creatorName: '圈主',
  expiresAt: invite.expiresAt,
  maxUses: 1,
  useCount: 0,
  revoked: false,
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
  const current = ref<Invite>(invite)
  const open = ref(true)
  const circleId = ref(1)
  const consumed = vi.fn()
  let state!: ReturnType<typeof useInviteStatus>
  const app = renderer.createApp({
    setup() {
      state = useInviteStatus(current, circleId, open, consumed)
      return () => h('div')
    },
  })
  app.mount({})
  unmounts.push(() => app.unmount())
  return { ...state, current, open, circleId, consumed }
}
async function flush() {
  await nextTick()
  await Promise.resolve()
  await nextTick()
}
beforeEach(() => {
  vi.useFakeTimers()
  mocks.invitations.mockReset().mockResolvedValue([row])
  vi.stubGlobal('document', {
    hidden: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })
  vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() })
})
afterEach(() => {
  unmounts.splice(0).forEach((unmount) => unmount())
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('单次邀请状态刷新', () => {
  it('打开时核对，成功消费后通知刷新并停止轮询', async () => {
    const state = setup()
    await flush()
    expect(state.state.value).toBe('available')
    mocks.invitations.mockResolvedValueOnce([{ ...row, useCount: 1, usedByName: '朋友' }])
    await vi.advanceTimersByTimeAsync(5000)
    expect(state.state.value).toBe('used')
    expect(state.usedByName.value).toBe('朋友')
    expect(state.consumed).toHaveBeenCalledOnce()
    await vi.advanceTimersByTimeAsync(10000)
    expect(mocks.invitations).toHaveBeenCalledTimes(2)
  })
  it('关闭或隐藏页面不继续读取，重新可见可核对', async () => {
    const state = setup()
    await flush()
    Object.assign(document, { hidden: true })
    await vi.advanceTimersByTimeAsync(5000)
    expect(mocks.invitations).toHaveBeenCalledOnce()
    Object.assign(document, { hidden: false })
    await state.refresh()
    expect(mocks.invitations).toHaveBeenCalledTimes(2)
    state.open.value = false
    await flush()
    await vi.advanceTimersByTimeAsync(10000)
    expect(mocks.invitations).toHaveBeenCalledTimes(2)
  })
  it('状态读取失败不能显示可用，重试恢复', async () => {
    mocks.invitations.mockRejectedValueOnce(new Error('网络中断'))
    const state = setup()
    await flush()
    expect(state.state.value).toBe('error')
    expect(state.error.value).toContain('网络中断')
    await state.refresh()
    expect(state.state.value).toBe('available')
    expect(state.error.value).toBe('')
  })
  it('旧邀请请求迟到不能把新链接标成已使用', async () => {
    let resolve!: (rows: InviteSummary[]) => void
    mocks.invitations.mockReturnValueOnce(
      new Promise<InviteSummary[]>((done) => {
        resolve = done
      }),
    )
    const state = setup()
    state.current.value = { ...invite, id: 8 }
    mocks.invitations.mockResolvedValueOnce([{ ...row, id: 8 }])
    await flush()
    resolve([{ ...row, useCount: 1 }])
    await flush()
    expect(state.state.value).toBe('available')
    expect(state.consumed).not.toHaveBeenCalled()
  })
  it('撤销或到期链接不能保持可复制状态', async () => {
    mocks.invitations.mockResolvedValueOnce([{ ...row, revoked: true }])
    const state = setup()
    await flush()
    expect(state.state.value).toBe('revoked')
    mocks.invitations.mockResolvedValueOnce([{ ...row, expiresAt: '2020-01-01T00:00:00Z' }])
    await state.refresh()
    expect(state.state.value).toBe('expired')
  })
})
