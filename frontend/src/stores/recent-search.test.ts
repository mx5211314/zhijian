import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { reactive } from 'vue'
import { useRecentSearchStore } from './recent-search'
const mocks = vi.hoisted(() => ({
  auth: { user: { id: 1 } as { id: number } | null, contentHidden: false },
  list: vi.fn(), remember: vi.fn(), forget: vi.fn(),
}))
vi.mock('./auth', () => ({ useAuthStore: () => mocks.auth }))
vi.mock('../lib/api', () => ({ errorMessage: (cause: Error) => cause.message }))
vi.mock('../lib/recent-search', () => ({ recentSearch: { list: mocks.list, remember: mocks.remember, forget: mocks.forget } }))
function deferred() {
  let resolve!: (value: string[]) => void
  const promise = new Promise<string[]>(done => { resolve = done })
  return { resolve, promise }
}
beforeEach(() => {
  vi.clearAllMocks(); setActivePinia(createPinia())
  mocks.auth = reactive({ user: { id: 1 }, contentHidden: false })
  mocks.list.mockResolvedValue([]); mocks.remember.mockImplementation((word: string) => Promise.resolve([word])); mocks.forget.mockResolvedValue([])
})
describe('个人最近搜索', () => {
  it('加载本人历史，空关键词不写入，同一置顶词不重复保存', async () => {
    const history = useRecentSearchStore(); await history.load(); await history.remember(' ')
    expect(mocks.remember).not.toHaveBeenCalled()
    await history.remember(' 海风 '); await history.remember('海风')
    expect(mocks.remember).toHaveBeenCalledTimes(1)
    expect(history.keywords).toEqual(['海风'])
  })
  it('旧读取不能覆盖新保存；删除等待保存完成，响应顺序一致', async () => {
    const read = deferred(), write = deferred()
    mocks.list.mockReturnValueOnce(read.promise); mocks.remember.mockReturnValueOnce(write.promise)
    const history = useRecentSearchStore(), reading = history.load(), saving = history.remember('新词')
    await Promise.resolve(); const deleting = history.forget('新词')
    expect(mocks.forget).not.toHaveBeenCalled()
    write.resolve(['新词']); await saving; await deleting
    read.resolve(['旧词']); await reading
    expect(history.keywords).toEqual([]); expect(history.busy).toBe(false)
  })
  it('退出立即清空且旧响应无效，切换账号重新加载', async () => {
    const pending = deferred()
    const history = useRecentSearchStore(); await history.remember('私密词')
    mocks.remember.mockReturnValueOnce(pending.promise)
    const saving = history.remember('迟到词'); await Promise.resolve()
    const signal = mocks.remember.mock.lastCall?.[1] as AbortSignal
    mocks.auth.contentHidden = true
    expect(signal.aborted).toBe(true); expect(history.keywords).toEqual([])
    pending.resolve(['迟到词']); await saving
    expect(history.keywords).toEqual([])
    mocks.auth.user = { id: 2 }; mocks.auth.contentHidden = false
    mocks.list.mockResolvedValueOnce(['另一个账号']); await history.load()
    expect(history.keywords).toEqual(['另一个账号'])
  })
  it('保存失败可重试且不会影响搜索结果', async () => {
    const history = useRecentSearchStore()
    mocks.remember.mockRejectedValueOnce(new Error('网络中断'))
    await history.remember('海风'); expect(history.error).toBe('网络中断')
    await history.retryFailed(); expect(history.error).toBe(''); expect(history.keywords).toEqual(['海风'])
  })
})
