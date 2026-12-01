import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick, reactive } from 'vue'
import { useSharedItemNoticeStore } from './shared-item-notices'
import type { SharedItemNotice } from '../lib/shared-items'
import { businessActivityEnabled } from '../lib/business-activity'

const mocks = vi.hoisted(() => ({ notices: vi.fn() }))
let auth: { user: { id: number } | undefined; contentHidden: boolean }
vi.mock('./auth', () => ({ useAuthStore: () => auth }))
vi.mock('../lib/shared-items', () => ({ sharedItems: mocks }))
const cleanups: (() => void)[] = []
function start() { const store = useSharedItemNoticeStore(); cleanups.push(() => store.$dispose()); return store }
function notice(id: number, itemName = '共享相机'): SharedItemNotice {
  return { id, circleId: 1, itemId: 1, itemName, loanId: 1, kind: 'DUE', dueOn: '2026-11-26', read: false, createdAt: '2026-11-26T00:00:00Z' }
}
async function flush() { await Promise.resolve(); await nextTick(); await Promise.resolve() }
beforeEach(() => {
  businessActivityEnabled.value = true
  vi.useFakeTimers(); vi.resetAllMocks(); setActivePinia(createPinia())
  vi.stubGlobal('document', { hidden: false }); auth = reactive({ user: { id: 1 }, contentHidden: false })
  mocks.notices.mockResolvedValue([])
})
afterEach(() => { cleanups.splice(0).forEach(dispose => dispose()); vi.unstubAllGlobals(); vi.useRealTimers() })

it('受限页面跳过借还提醒，恢复业务路由才读取', async () => {
  businessActivityEnabled.value = false
  const store = start(); await store.load()
  expect(mocks.notices).not.toHaveBeenCalled()
  businessActivityEnabled.value = true; await flush()
  expect(mocks.notices).toHaveBeenCalledOnce()
  businessActivityEnabled.value = false
  await vi.advanceTimersByTimeAsync(60000)
  expect(mocks.notices).toHaveBeenCalledOnce(); expect(store.items).toEqual([])
})

it('切换账号立即撤掉借还提醒，旧账号的迟到结果不能覆盖新账号', async () => {
  let finish!: (rows: SharedItemNotice[]) => void
  mocks.notices.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  const store = start()
  mocks.notices.mockResolvedValueOnce([notice(2, '当前账号的帐篷')]); auth.user = { id: 2 }
  expect(store.items).toEqual([])
  await flush(); finish([notice(1, '上个账号的私人物品')]); await flush()
  expect(store.items.map(row => row.itemName)).toEqual(['当前账号的帐篷']); expect(store.unread).toBe(1)
})
it('锁定内容和退出登录会清空提醒并停止轮询', async () => {
  mocks.notices.mockResolvedValueOnce([notice(1)]); const store = start(); await flush()
  expect(store.unread).toBe(1)
  auth.contentHidden = true; expect(store.items).toEqual([])
  const calls = mocks.notices.mock.calls.length; await vi.advanceTimersByTimeAsync(60000)
  expect(mocks.notices).toHaveBeenCalledTimes(calls)
  mocks.notices.mockResolvedValueOnce([notice(2)]); auth.contentHidden = false; await flush()
  expect(store.unread).toBe(1); auth.user = undefined
  expect(store.items).toEqual([]); expect(store.unread).toBe(0)
})
it('权限或网络读取失败清空旧标题，恢复后重新统计未读', async () => {
  mocks.notices.mockResolvedValueOnce([notice(1)]); const store = start(); await flush()
  mocks.notices.mockRejectedValueOnce(new Error('已退出圈子')); await store.load()
  expect(store.items).toEqual([])
  mocks.notices.mockResolvedValueOnce([{ ...notice(2), read: true }, notice(3)]); await store.load()
  expect(store.unread).toBe(1)
})
