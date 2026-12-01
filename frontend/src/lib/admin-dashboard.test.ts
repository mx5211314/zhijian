import { afterEach, describe, expect, it, vi } from 'vitest'
import { adminDashboard, adminTime } from './admin-dashboard'
const http = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('./api', () => ({ http }))
afterEach(() => vi.clearAllMocks())

describe('站点管理仪表板接口', () => {
  it('统计、容量、错误、公告记录和审计各自读取只读管理接口', async () => {
    http.get.mockResolvedValue({ data: { items: [], nextCursor: null } })
    await adminDashboard.overview()
    await adminDashboard.storage()
    await adminDashboard.errors(24, 'UPLOAD')
    await adminDashboard.publications(18, 'ANNOUNCEMENT_PUBLISH')
    await adminDashboard.audits(12, 'OPERATIONS_BACKUP')
    expect(http.get.mock.calls).toEqual([
      ['/admin/dashboard'],
      ['/admin/dashboard/storage'],
      ['/admin/dashboard/errors', { params: { cursor: 24, category: 'UPLOAD' } }],
      ['/admin/dashboard/publications', { params: { cursor: 18, action: 'ANNOUNCEMENT_PUBLISH' } }],
      ['/admin/dashboard/audits', { params: { cursor: 12, action: 'OPERATIONS_BACKUP' } }],
    ])
  })
  it('给出含秒的本地时间且安全处理空值', () => {
    expect(adminTime()).toBe('暂无时间')
    expect(adminTime('无效日期')).toBe('时间不可用')
    expect(adminTime('2026-11-27T01:02:03Z')).toMatch(/2026.*11.*27.*09.*02.*03/)
  })
})
