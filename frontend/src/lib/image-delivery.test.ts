import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  canPreloadImages,
  imageSources,
  imageVariant,
  NeighborImagePreloader,
} from './image-delivery'

beforeEach(() => {
  vi.stubGlobal('navigator', { connection: {} })
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:neighbor')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('图片尺寸分发', () => {
  it('只为私有媒体生成白名单尺寸，不改外部、静态和公开分享图片', () => {
    expect(imageVariant('/api/media/abc-123')).toBe('/api/media/abc-123?width=640')
    expect(imageVariant('/api/media/abc-123', 321)).toBe('/api/media/abc-123?width=640')
    expect(imageVariant('/api/media/abc-123', 5000)).toBe('/api/media/abc-123?width=1280')
    for (const url of [
      'https://example.com/a.jpg',
      '//example.com/a.jpg',
      'blob:local',
      '/api/public/posts/1/media/a',
      '/api/media/a?token=secret',
    ]) {
      expect(imageVariant(url)).toBe(url)
      expect(imageSources(url)).toBeUndefined()
    }
  })
  it('内置封面也使用预生成缩略图，其他静态地址保持原样', () => {
    expect(imageVariant('/images/forest.jpg', 320)).toBe('/images/responsive/forest-320.jpg')
    expect(imageSources('/images/mountain.jpg')).toContain(
      '/images/responsive/mountain-1280.jpg 1280w',
    )
    expect(imageVariant('/images/custom.jpg')).toBe('/images/custom.jpg')
  })
  it('为手机、平板、桌面提供候选，并用真实原图宽度封顶描述符', () => {
    expect(imageSources('/api/media/abc')).toContain('width=1280 1280w')
    expect(imageSources('/api/media/abc', 800)).toBe(
      '/api/media/abc?width=160 160w, /api/media/abc?width=320 320w, /api/media/abc?width=640 640w, /api/media/abc?width=960 800w',
    )
    expect(imageSources('/api/media/abc', 50)).toBe('/api/media/abc?width=160 50w')
  })
})

describe('相邻图片预加载', () => {
  const photos = [
    { id: 'a', postId: 1 },
    { id: 'b', postId: 2 },
    { id: 'c', postId: 3 },
  ]
  const verified = async (photo: { id: string }) => ({
    id: photo.id,
    url: '/api/media/' + photo.id,
  })
  const response = () => ({
    ok: true,
    blob: async () => new Blob(['image'], { type: 'image/jpeg' }),
  })
  it('最多预取前后两张，重复调用不重复下载，切换可以复用', async () => {
    const fetch = vi.fn().mockImplementation(response)
    vi.stubGlobal('fetch', fetch)
    const preloader = new NeighborImagePreloader()
    await preloader.preload(photos, verified)
    await preloader.preload(photos.slice(0, 2), verified)
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(fetch).toHaveBeenCalledWith(
      '/api/media/a',
      expect.objectContaining({ credentials: 'same-origin', cache: 'no-store' }),
    )
    expect(preloader.get('a', '/api/media/a')).toBe('blob:neighbor')
    expect(preloader.get('a', '/api/media/changed')).toBeUndefined()
    preloader.retain(['a'])
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1)
    preloader.clear()
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2)
  })
  it('无权限或下载失败不会暴露预取 URL，之后可以重试', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: false })
    vi.stubGlobal('fetch', fetch)
    const preloader = new NeighborImagePreloader()
    await preloader.preload([photos[0]!], async () => undefined)
    expect(fetch).not.toHaveBeenCalled()
    await preloader.preload([photos[0]!], verified)
    expect(preloader.get('a', '/api/media/a')).toBeUndefined()
    fetch.mockImplementation(response)
    await preloader.preload([photos[0]!], verified)
    expect(preloader.get('a', '/api/media/a')).toBe('blob:neighbor')
    preloader.clear()
  })
  it('关闭时取消在途请求，忽略已经过期的完成回调', async () => {
    let finish!: (photo: { id: string; url: string }) => void
    let signal!: AbortSignal
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const preloader = new NeighborImagePreloader()
    const pending = preloader.preload([photos[0]!], (_, abort) => {
      signal = abort
      return new Promise((resolve) => {
        finish = resolve
      })
    })
    preloader.clear()
    finish({ id: 'a', url: '/api/media/a' })
    await pending
    expect(signal.aborted).toBe(true)
    expect(fetch).not.toHaveBeenCalled()
    expect(URL.createObjectURL).not.toHaveBeenCalled()
  })
  it('省流量和慢速网络不预加载，不影响正常打开照片', async () => {
    const resolve = vi.fn()
    for (const connection of [
      { saveData: true },
      { effectiveType: '2g' },
      { effectiveType: 'slow-2g' },
    ]) {
      vi.stubGlobal('navigator', { connection })
      expect(canPreloadImages()).toBe(false)
      await new NeighborImagePreloader().preload(photos, resolve)
    }
    expect(resolve).not.toHaveBeenCalled()
  })
})
