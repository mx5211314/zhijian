import { beforeEach, describe, expect, it, vi } from 'vitest'
const post = vi.hoisted(() => vi.fn())
vi.mock('./api', () => ({ http: { post } }))
import { memoryBookOutput, memoryBookShareUrl, type OutputRequest } from './memory-book-output'
const input: OutputRequest = { revision: 7, format: 'PHOTOS', photosPerPage: 4, confirmed: true }
beforeEach(() => post.mockReset())
describe('实体回忆册输出客户端', () => {
  it('分享地址只用当前来源与指定册编号', () => {
    expect(memoryBookShareUrl(42, 'https://between.example.test')).toBe(
      'https://between.example.test/memory-books?book=42',
    )
  })
  it('下载与预览保留当前版本、格式与本人确认', async () => {
    const blob = new Blob(['%PDF'], { type: 'application/pdf' })
    post.mockResolvedValueOnce({ data: blob })
    expect(await memoryBookOutput.download(3, input)).toBe(blob)
    expect(post).toHaveBeenCalledWith('/memory-books/3/output', input, {
      responseType: 'blob',
      timeout: 120000,
    })
    post.mockResolvedValueOnce({ data: { pageCount: 2 } })
    expect(await memoryBookOutput.preview(3, input)).toEqual({ pageCount: 2 })
  })
  it('把二进制响应里的权限和版本错误显示为可读提示', async () => {
    post.mockRejectedValueOnce({
      response: { data: new Blob([JSON.stringify({ message: '来源已变化，请重新确认' })]) },
    })
    await expect(memoryBookOutput.download(3, input)).rejects.toThrow('来源已变化，请重新确认')
  })
  it('二维码携带精确版本且非 JSON 失败保持原异常', async () => {
    const blob = new Blob(['png'])
    post.mockResolvedValueOnce({ data: blob })
    expect(
      await memoryBookOutput.qr(5, 9, 'https://between.example.test/memory-books?book=5'),
    ).toBe(blob)
    expect(post.mock.calls[0]?.[1]).toEqual({
      revision: 9,
      shareUrl: 'https://between.example.test/memory-books?book=5',
    })
    const cause = { response: { data: new Blob(['gateway unavailable']) } }
    post.mockRejectedValueOnce(cause)
    await expect(memoryBookOutput.download(3, input)).rejects.toBe(cause)
  })
})
