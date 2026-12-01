import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useAuthStore } from './auth'
import { useUndoStore } from './undo'
import type { User } from '../types'

const mocks = vi.hoisted(() => ({ message: vi.fn() }))
vi.mock('./space', () => ({ useSpaceStore: () => mocks }))
vi.mock('../lib/api', () => ({ api: {}, errorMessage: (cause: Error) => cause.message }))
let undo: ReturnType<typeof useUndoStore>
beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  setActivePinia(createPinia())
  useAuthStore().user = { id: 1 } as User
  undo = useUndoStore()
})
afterEach(() => { undo.$dispose(); vi.useRealTimers() })
function offer(key = 'record:1', action = vi.fn().mockResolvedValue(undefined)) {
  undo.offer({ key, text: '记录已删除', ownerId: 1, undo: action })
  return action
}

describe('操作后撤销', () => {
  it('连续操作独立计时，普通消息不会移除撤销', async () => {
    offer('one')
    await vi.advanceTimersByTimeAsync(5000)
    offer('two')
    mocks.message('普通成功消息')
    expect(undo.items).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(5000)
    expect(undo.items.map((item) => item.key)).toEqual(['two'])
    await vi.advanceTimersByTimeAsync(5000)
    expect(undo.items).toEqual([])
  })
  it('重复点击只提交一次，提交期间不因入口超时误判失败', async () => {
    let resolve!: () => void
    const action = vi.fn(() => new Promise<void>((done) => { resolve = done }))
    offer('one', action)
    const id = undo.items[0]!.id
    const pending = undo.undo(id)
    await undo.undo(id)
    await vi.advanceTimersByTimeAsync(10000)
    expect(action).toHaveBeenCalledOnce()
    expect(undo.items[0]?.pending).toBe(true)
    resolve()
    await pending
    expect(undo.items).toEqual([])
    expect(mocks.message).toHaveBeenCalledWith('已撤销，内容已恢复')
  })
  it('失败保留原期限内重试，重试不延长期限', async () => {
    const action = vi.fn().mockRejectedValueOnce(new Error('网络中断')).mockResolvedValueOnce(undefined)
    offer('one', action)
    const id = undo.items[0]!.id
    await undo.undo(id)
    expect(undo.items[0]).toMatchObject({ pending: false, error: '网络中断' })
    await vi.advanceTimersByTimeAsync(5000)
    await undo.undo(id)
    expect(action).toHaveBeenCalledTimes(2)
    expect(undo.items).toEqual([])
  })
  it('服务端更短期限优先，过期动作不能执行', async () => {
    const action = vi.fn()
    undo.offer({ key: 'one', ownerId: 1, text: '已删除', expiresAt: Date.now() + 500, undo: action })
    const id = undo.items[0]!.id
    await vi.advanceTimersByTimeAsync(500)
    await undo.undo(id)
    expect(action).not.toHaveBeenCalled()
    expect(undo.items).toEqual([])
  })
  it('相同对象新操作替换旧入口，不影响其他对象', () => {
    offer('bookmark:1'); offer('bookmark:2'); offer('bookmark:1')
    expect(undo.items.map((item) => item.key)).toEqual(['bookmark:2', 'bookmark:1'])
    undo.invalidate('bookmark:1')
    expect(undo.items.map((item) => item.key)).toEqual(['bookmark:2'])
  })
  it.each(['hidden', 'account'])('退出或切换账号立即清除，旧请求结果不出现成功提示：%s', async (kind) => {
    let resolve!: () => void
    offer('one', vi.fn(() => new Promise<void>((done) => { resolve = done })))
    const pending = undo.undo(undo.items[0]!.id)
    if (kind === 'hidden') useAuthStore().contentHidden = true
    else useAuthStore().user = { id: 2 } as User
    expect(undo.items).toEqual([])
    offer()
    expect(undo.items).toEqual([])
    resolve(); await pending
    expect(mocks.message).not.toHaveBeenCalled()
  })
})
