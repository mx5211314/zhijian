import { afterEach, describe, expect, it, vi } from 'vitest'
import { operationBytes, siteOperations } from './site-operations'
const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn() }))
vi.mock('./api', () => ({ http }))
afterEach(() => vi.clearAllMocks())
describe('站点运维客户端', () => {
  it('容量单位准确，非法值不显示为负容量', () => {
    expect(operationBytes(0)).toBe('0 B')
    expect(operationBytes(-1)).toBe('0 B')
    expect(operationBytes(Infinity)).toBe('0 B')
    expect(operationBytes(1024)).toBe('1 KB')
    expect(operationBytes(1536)).toBe('1.5 KB')
    expect(operationBytes(1024 ** 3)).toBe('1 GB')
  })
  it('只通过管理接口查询故障并传递游标和分类', async () => {
    http.get.mockResolvedValue({ data: { items: [], nextCursor: null } })
    await siteOperations.faults(55, 'MAIL')
    expect(http.get).toHaveBeenCalledWith('/admin/operations/faults', {
      params: { cursor: 55, category: 'MAIL' },
    })
  })
  it('备份必须传确认，恢复不接收客户端目录或数据库参数', async () => {
    http.post.mockResolvedValue({ data: { id: 'created' } })
    await expect(siteOperations.backup()).resolves.toEqual({ id: 'created' })
    expect(http.post).toHaveBeenCalledWith('/admin/operations/backups', { confirmed: true })
    await siteOperations.drill('uuid/../x')
    expect(http.post).toHaveBeenLastCalledWith('/admin/operations/backups/uuid%2F..%2Fx/drills', {
      confirmed: true,
    })
  })
  it('维护保存传递乐观锁版本，失败原样交由页面处理', async () => {
    const input = {
      enabled: true,
      mode: 'READ_ONLY' as const,
      message: '维护提示',
      retentionDays: 30,
      revision: 8,
    }
    http.put.mockRejectedValue(new Error('配置已更新'))
    await expect(siteOperations.maintenance(input)).rejects.toThrow('配置已更新')
    expect(http.put).toHaveBeenCalledWith('/admin/operations/maintenance', input)
  })
})
