import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useSpaceStore } from './space'
import { useFeedbackStore } from './feedback'

const mocks = vi.hoisted(() => ({
  circles: vi.fn(),
  notifications: vi.fn(),
  archivedCircles: vi.fn(),
}))
vi.mock('../lib/api', () => ({ api: mocks, errorMessage: (e: Error) => e.message }))
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}
beforeEach(() => {
  setActivePinia(createPinia())
  vi.resetAllMocks()
  mocks.circles.mockResolvedValue([])
  mocks.notifications.mockResolvedValue([])
  mocks.archivedCircles.mockResolvedValue([])
})
describe('列表加载与已提交操作反馈', () => {
  it('读取失败不假装已加载，允许再次加载', async () => {
    mocks.notifications.mockRejectedValueOnce(new Error('网络中断'))
    const space = useSpaceStore()
    await expect(space.load()).rejects.toThrow('网络中断')
    expect(space.loaded).toBe(true)
    expect(space.responsesError).toBe('网络中断')
    expect(space.circlesError).toBe('')
    expect(space.loading).toBe(false)
    expect(space.loadError).toBe('网络中断')
    await space.load()
    expect(space.loaded).toBe(true)
    expect(space.loadError).toBe('')
  })
  it('消息失败不会丢掉本次成功获取的圈子，圈子失败不会清掉消息', async () => {
    const space = useSpaceStore()
    mocks.circles.mockResolvedValueOnce([{ id: 7 }])
    mocks.notifications.mockRejectedValueOnce(new Error('消息 502'))
    await expect(space.load()).rejects.toThrow('消息 502')
    expect(space.circles).toEqual([{ id: 7 }])
    mocks.circles.mockRejectedValueOnce(new Error('圈子 502'))
    mocks.notifications.mockResolvedValueOnce([{ id: 9, read: false }])
    await expect(space.load()).rejects.toThrow('圈子 502')
    expect(space.notifications).toEqual([{ id: 9, read: false }])
    expect(space.circles).toEqual([{ id: 7 }])
  })
  it('写入后的刷新失败不让调用者再次报提交失败', async () => {
    mocks.circles.mockRejectedValueOnce(new Error('网络中断'))
    const space = useSpaceStore()
    await expect(space.changed()).resolves.toBeUndefined()
    expect(space.refreshKey).toBe(1)
    expect(space.loadError).toBe('网络中断')
    expect(space.toast?.text).toContain('已保存成功')
    expect(space.toast?.error).toBe(false)
    expect(space.refreshNotice).toBe(true)
    expect(useFeedbackStore().failures).toEqual([])
    space.reset()
  })
  it('旧列表错误不污染新的成功提示，真正的提交错误仍保持错误状态', () => {
    const space = useSpaceStore()
    space.loadError = '旧列表读取失败'
    space.message('修改已保存。')
    expect(space.toast).toMatchObject({ text: '修改已保存。', error: false })
    space.message('提交被拒绝。', true)
    expect(space.toast).toMatchObject({ text: '提交被拒绝。', error: true })
    space.reset()
  })
  it('刷新重试只读取，重复点击合并，失败保留入口，成功清除', async () => {
    const space = useSpaceStore()
    space.message('原修改已保存。')
    mocks.circles.mockRejectedValueOnce(new Error('首次断网'))
    await space.changed()
    expect(space.toast).toMatchObject({ text: '原修改已保存。', error: false })
    mocks.circles.mockRejectedValueOnce(new Error('仍然断网'))
    await space.retryChangedLists()
    expect(space.refreshNotice).toBe(true)
    expect(space.refreshingLists).toBe(false)
    const wait = deferred<never[]>()
    mocks.circles.mockReturnValueOnce(wait.promise)
    const retry = space.retryChangedLists()
    expect(space.refreshingLists).toBe(true)
    await space.retryChangedLists()
    expect(mocks.circles).toHaveBeenCalledTimes(3)
    wait.resolve([])
    await retry
    expect(space.refreshingLists).toBe(false)
    expect(space.refreshNotice).toBe(false)
    expect(space.loadError).toBe('')
    space.reset()
  })
  it('退出清除刷新提示，迟到的刷新失败不能恢复旧提示', async () => {
    const space = useSpaceStore()
    const wait = deferred<never[]>()
    mocks.circles.mockReturnValueOnce(wait.promise)
    space.refreshNotice = true
    const retry = space.retryChangedLists()
    space.reset()
    wait.resolve([])
    await retry
    expect(space.refreshNotice).toBe(false)
    expect(space.refreshingLists).toBe(false)
  })
  it('退出期间未完成读取不能恢复旧账号的数据', async () => {
    const wait = deferred<never[]>()
    mocks.circles.mockReturnValueOnce(wait.promise)
    const space = useSpaceStore()
    const request = space.load()
    expect(space.loading).toBe(true)
    space.message('旧账号提示')
    space.reset()
    wait.resolve([])
    await request
    expect(space.loaded).toBe(false)
    expect(space.loading).toBe(false)
    expect(space.toast).toBeUndefined()
  })
  it('刷新失败保留已加载的列表，不显示空结果', async () => {
    const space = useSpaceStore()
    mocks.notifications.mockResolvedValueOnce([{ id: 1, read: false }])
    await space.load()
    mocks.notifications.mockRejectedValueOnce(new Error('临时失败'))
    await expect(space.load()).rejects.toThrow()
    expect(space.notifications).toHaveLength(1)
    expect(space.loaded).toBe(true)
  })
})
