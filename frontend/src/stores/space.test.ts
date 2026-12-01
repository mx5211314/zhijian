import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useSpaceStore } from './space'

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
    expect(space.toast?.text).toContain('操作已完成')
    space.reset()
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
