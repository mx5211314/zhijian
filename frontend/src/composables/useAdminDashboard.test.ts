import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { useAdminDashboard } from './useAdminDashboard'
import { adminDashboard } from '../lib/admin-dashboard'

vi.mock('../lib/admin-dashboard', async () => {
  const actual =
    await vi.importActual<typeof import('../lib/admin-dashboard')>('../lib/admin-dashboard')
  return {
    ...actual,
    adminDashboard: {
      overview: vi.fn(),
      storage: vi.fn(),
      errors: vi.fn(),
      publications: vi.fn(),
      audits: vi.fn(),
    },
  }
})
const api = vi.mocked(adminDashboard)
const page = <T extends { id: number }>(ids: number[], nextCursor: number | null = null) => ({
  items: ids.map((id) => ({ id })) as T[],
  nextCursor,
})
let scope: ReturnType<typeof effectScope>, result: ReturnType<typeof useAdminDashboard>
const owner = ref<number | null>(1)
function setup() {
  scope = effectScope()
  scope.run(() => {
    result = useAdminDashboard(() => owner.value)
  })
}
async function flush() {
  for (let i = 0; i < 7; i++) {
    await Promise.resolve()
    await nextTick()
  }
}
beforeEach(() => {
  vi.resetAllMocks()
  owner.value = 1
  api.overview.mockResolvedValue({
    accounts: 4,
    circles: 2,
    activeCircles: 2,
    archivedCircles: 0,
    pendingRequests: 1,
    publishedAnnouncements: 3,
    draftAnnouncements: 0,
    withdrawnAnnouncements: 0,
    measuredAt: 'now',
  })
  api.storage.mockResolvedValue({
    imageBytes: 0,
    imageCount: 0,
    attachmentBytes: 0,
    attachmentCount: 0,
    otherBytes: 0,
    usedBytes: 0,
    remainingBytes: 100,
    capacityBytes: 100,
    capacitySource: 'SITE_QUOTA',
    measuredAt: 'now',
  })
  api.errors.mockResolvedValue(
    page<Awaited<ReturnType<typeof adminDashboard.errors>>['items'][number]>([4]),
  )
  api.publications.mockResolvedValue(
    page<Awaited<ReturnType<typeof adminDashboard.publications>>['items'][number]>([3]),
  )
  api.audits.mockResolvedValue(
    page<Awaited<ReturnType<typeof adminDashboard.audits>>['items'][number]>([2]),
  )
  setup()
})
afterEach(() => scope.stop())

describe('站点管理数据状态', () => {
  it('分离加载和筛选；管理员权限失效立即清除所有管理数据', async () => {
    await flush()
    expect(result.overview.data?.accounts).toBe(4)
    expect(result.errors.items.map((x) => x.id)).toEqual([4])
    result.errors.filter = 'MAIL'
    await flush()
    expect(api.errors).toHaveBeenLastCalledWith(undefined, 'MAIL')
    expect(result.errors.items.map((x) => x.id)).toEqual([4])
    const denied = Object.assign(new Error('Forbidden'), {
      isAxiosError: true,
      response: { status: 403 },
    })
    api.storage.mockRejectedValueOnce(denied)
    await result.loadStorage()
    await flush()
    expect(result.denied.value).toBe(true)
    expect(result.overview.data).toBeNull()
    expect(result.errors.items).toEqual([])
  })
  it('翻页失败保留先前数据与游标，重试时去重', async () => {
    await flush()
    result.errors.nextCursor = 2
    api.errors.mockRejectedValueOnce(new Error('短暂断网'))
    await result.loadErrors(true)
    expect(result.errors.items.map((x) => x.id)).toEqual([4])
    expect(result.errors.nextCursor).toBe(2)
    expect(result.errors.retryMore).toBe(true)
    api.errors.mockResolvedValueOnce(
      page<Awaited<ReturnType<typeof adminDashboard.errors>>['items'][number]>([4, 3, 2]),
    )
    await result.loadErrors(result.errors.retryMore)
    expect(result.errors.items.map((x) => x.id)).toEqual([4, 3, 2])
    expect(result.errors.nextCursor).toBeNull()
  })
  it('账号切换时清理旧数据并忽略之前账号尚未完成的请求', async () => {
    let resolve!: (value: Awaited<ReturnType<typeof adminDashboard.overview>>) => void
    scope.stop()
    api.overview.mockReturnValueOnce(
      new Promise((done) => {
        resolve = done
      }),
    )
    setup()
    await nextTick()
    owner.value = 2
    await flush()
    resolve({
      accounts: 999,
      circles: 0,
      activeCircles: 0,
      archivedCircles: 0,
      pendingRequests: 0,
      publishedAnnouncements: 0,
      draftAnnouncements: 0,
      withdrawnAnnouncements: 0,
      measuredAt: 'late',
    })
    await flush()
    expect(result.overview.data?.accounts).toBe(4)
  })
})
