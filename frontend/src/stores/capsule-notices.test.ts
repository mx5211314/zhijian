import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick, reactive } from 'vue'
import { useCapsuleNoticeStore } from './capsule-notices'
import type { CapsuleNotice } from '../lib/capsules'
import { businessActivityEnabled } from '../lib/business-activity'

const mocks = vi.hoisted(() => ({ notices: vi.fn(), read: vi.fn() }))
let auth: { user: { id: number } | undefined; contentHidden: boolean }
vi.mock('./auth', () => ({ useAuthStore: () => auth }))
vi.mock('../lib/capsules', () => ({ capsules: mocks }))
vi.mock('../lib/api', () => ({ errorMessage: (cause: Error) => cause.message }))
const dispose: (() => void)[] = []
function start() { const store = useCapsuleNoticeStore(); dispose.push(() => store.$dispose()); return store }
function notice(id: number, title = '约好的未来'): CapsuleNotice { return { id, capsuleId: id, title, kind: 'OPENED', opensOn: '2026-11-26', createdAt: '2026-11-26T00:00:00Z', read: false } }
async function flush() { await Promise.resolve(); await nextTick(); await Promise.resolve() }
beforeEach(() => {
  businessActivityEnabled.value = true
  vi.useFakeTimers(); vi.resetAllMocks(); setActivePinia(createPinia())
  vi.stubGlobal('document', { hidden: false })
  auth = reactive({ user: { id: 1 }, contentHidden: false })
  mocks.notices.mockResolvedValue([]); mocks.read.mockResolvedValue(undefined)
})
afterEach(() => { dispose.splice(0).forEach(fn => fn()); vi.unstubAllGlobals(); vi.useRealTimers() })

describe('时间胶囊通知的账号和隐私边界', () => {
  it('受限路由不读取通知，权限检查完成后才启动，离开后停止轮询', async () => {
    businessActivityEnabled.value = false
    const store = start(); await store.load()
    expect(mocks.notices).not.toHaveBeenCalled()
    businessActivityEnabled.value = true; await flush()
    expect(mocks.notices).toHaveBeenCalledOnce()
    businessActivityEnabled.value = false
    await vi.advanceTimersByTimeAsync(60000)
    expect(mocks.notices).toHaveBeenCalledOnce(); expect(store.items).toEqual([])
  })
  it('账号切换立即清空通知，旧账号的迟到响应不能覆盖当前账号', async () => {
    let finish!: (rows: CapsuleNotice[]) => void
    mocks.notices.mockReturnValueOnce(new Promise(done => { finish = done }))
    const store = start()
    mocks.notices.mockResolvedValueOnce([notice(2, '当前账号的提醒')])
    auth.user = { id: 2 }
    expect(store.items).toEqual([])
    await flush()
    finish([notice(1, '上个账号的私密标题')]); await flush()
    expect(store.items.map(item => item.title)).toEqual(['当前账号的提醒'])
    expect(store.unread).toBe(1)
  })

  it('旧账号的已读响应不能标记新账号的数据', async () => {
    mocks.notices.mockResolvedValueOnce([notice(1)])
    const store = start(); await flush()
    let finish!: () => void
    mocks.read.mockReturnValueOnce(new Promise<void>(done => { finish = done }))
    const reading = store.read([1])
    mocks.notices.mockResolvedValueOnce([notice(1, '新账号的提醒')])
    auth.user = { id: 2 }; await flush()
    finish(); await reading
    expect(store.items).toEqual([notice(1, '新账号的提醒')])
    expect(store.unread).toBe(1)
  })

  it('读取失败清空标题，内容锁定后停止轮询，解锁重新加载', async () => {
    mocks.notices.mockResolvedValueOnce([notice(1)])
    const store = start(); await flush()
    mocks.notices.mockRejectedValueOnce(new Error('无权读取'))
    await store.load()
    expect(store.items).toEqual([]); expect(store.error).toBe('无权读取')
    auth.contentHidden = true
    const calls = mocks.notices.mock.calls.length
    await vi.advanceTimersByTimeAsync(60000)
    expect(mocks.notices).toHaveBeenCalledTimes(calls)
    expect(store.items).toEqual([])
    mocks.notices.mockResolvedValueOnce([notice(2)])
    auth.contentHidden = false; await flush()
    expect(store.items.map(item => item.id)).toEqual([2]); expect(store.error).toBe('')
    auth.user = undefined
    expect(store.items).toEqual([]); expect(store.unread).toBe(0)
  })
})
