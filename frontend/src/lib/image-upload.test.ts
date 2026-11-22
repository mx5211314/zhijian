import { afterEach, describe, expect, it, vi } from 'vitest'
import { inspectImage, MAX_SOURCE_BYTES, prepareImageUpload } from './image-upload'

function png(width = 120, height = 80) {
  const bytes = new Uint8Array(32)
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10])
  bytes.set([73, 72, 68, 82], 12)
  const view = new DataView(bytes.buffer)
  view.setUint32(16, width)
  view.setUint32(20, height)
  return bytes
}

afterEach(() => vi.unstubAllGlobals())

describe('图片内容与资源边界', () => {
  it('识别 PNG 并拒绝超大像素和损坏文件', () => {
    expect(inspectImage(png())).toEqual({ type: 'image/png', width: 120, height: 80 })
    expect(() => inspectImage(png(10000, 10000))).toThrow('像素过大')
    expect(() => inspectImage(png(20000, 1))).toThrow('像素过大')
    expect(() => inspectImage(png(0, 2))).toThrow('像素过大')
    expect(() => inspectImage(new Uint8Array([255, 216, 255, 192]))).toThrow('有效')
  })

  it('识别 JPEG、GIF、BMP 与三种 WebP 文件头', () => {
    expect(inspectImage(new Uint8Array([255, 216, 255, 192, 0, 8, 8, 0, 20, 0, 30, 1]))).toEqual({
      type: 'image/jpeg',
      width: 30,
      height: 20,
    })
    const gif = new Uint8Array([71, 73, 70, 56, 57, 97, 30, 0, 20, 0])
    expect(inspectImage(gif).type).toBe('image/gif')
    const bmp = new Uint8Array(30)
    bmp.set([66, 77])
    const bv = new DataView(bmp.buffer)
    bv.setUint32(14, 40, true)
    bv.setInt32(18, 30, true)
    bv.setInt32(22, -20, true)
    expect(inspectImage(bmp)).toEqual({ type: 'image/bmp', width: 30, height: 20 })
    for (const chunk of ['VP8X', 'VP8L', 'VP8 ']) {
      const bytes = new Uint8Array(32)
      bytes.set(new TextEncoder().encode('RIFF'), 0)
      bytes.set(new TextEncoder().encode('WEBP' + chunk), 8)
      if (chunk === 'VP8X') {
        bytes[24] = 29
        bytes[27] = 19
      }
      if (chunk === 'VP8L') {
        bytes[20] = 47
        new DataView(bytes.buffer).setUint32(21, 29 | (19 << 14), true)
      }
      if (chunk === 'VP8 ') {
        bytes.set([157, 1, 42, 30, 0, 20, 0], 23)
      }
      expect(inspectImage(bytes)).toEqual({ type: 'image/webp', width: 30, height: 20 })
    }
  })

  it('拒绝 SVG、伪造图片、HEIC 并提供转换提示', () => {
    expect(() =>
      inspectImage(new TextEncoder().encode('<svg><script>alert(1)</script></svg>')),
    ).toThrow('SVG')
    expect(() => inspectImage(new TextEncoder().encode('0000ftypheic0000'))).toThrow('先转换')
  })

  it('解码前拒绝过大原文件，不读取内容', async () => {
    const arrayBuffer = vi.fn()
    await expect(
      prepareImageUpload({ size: MAX_SOURCE_BYTES + 1, arrayBuffer } as unknown as File),
    ).rejects.toThrow('32 MB')
    expect(arrayBuffer).not.toHaveBeenCalled()
    await expect(prepareImageUpload(new File([], 'empty.jpg'))).rejects.toThrow('为空')
  })

  it('空 MIME 可处理，按方向解码、缩小并释放位图与画布', async () => {
    const close = vi.fn()
    const bitmap = vi.fn().mockResolvedValue({ width: 4000, height: 3000, close })
    const drawImage = vi.fn()
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({ drawImage }),
      toBlob: (done: (blob: Blob) => void, type: string) => done(new Blob(['encoded'], { type })),
    }
    vi.stubGlobal('createImageBitmap', bitmap)
    vi.stubGlobal('document', { createElement: () => canvas })
    const output = await prepareImageUpload(new File([png(4000, 3000)], '旅行.png', { type: '' }))
    expect(output.type).toBe('image/png')
    expect(output.name).toBe('旅行.png')
    expect(bitmap).toHaveBeenCalledWith(expect.any(Blob), { imageOrientation: 'from-image' })
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 2560, 1920)
    expect(close).toHaveBeenCalledOnce()
    expect(canvas.width).toBe(0)
  })

  it('PNG 超过输出限制会改成白底 JPEG 压缩', async () => {
    const fillRect = vi.fn()
    const context = { drawImage: vi.fn(), fillRect, fillStyle: '' }
    const types: string[] = []
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn().mockResolvedValue({ width: 120, height: 80, close: vi.fn() }),
    )
    vi.stubGlobal('document', {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => context,
        toBlob: (done: (blob: Blob) => void, type: string) => {
          types.push(type)
          done(
            new Blob([type === 'image/png' ? new Uint8Array(9 * 1024 * 1024) : 'small'], { type }),
          )
        },
      }),
    })
    const output = await prepareImageUpload(new File([png()], '透明.webp'))
    expect(output.name).toBe('透明.jpg')
    expect(types).toEqual(['image/png', 'image/jpeg'])
    expect(fillRect).toHaveBeenCalled()
  })
})
