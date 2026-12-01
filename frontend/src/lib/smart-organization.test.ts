import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { readPhotoMetadata, coordinateLabel } from './photo-metadata'
import { smartExif, smartJpeg } from '../../tests/fixtures/smart-photo'
import { similarPhotoHashes } from './photo-fingerprint'
import { appendConfirmedText, suggestRecordSummary } from './record-summary'
import { inspectPhotoImport } from './image-upload'
import { recognizePhotoText } from './local-ocr'

afterEach(() => vi.unstubAllGlobals())
describe('本机照片信息', () => {
  it('读取两种字节序的日期时间和 GPS，坐标只作为候选值', () => {
    for (const little of [true, false]) {
      const result = readPhotoMetadata(new Uint8Array([255, 216, ...smartExif(undefined, little), 255, 217]))
      expect(result.captureDate).toBe('2001-07-06')
      expect(result.capturedAt).toBe('2001-07-06 12:34:56')
      expect(result.coordinates?.latitude).toBeCloseTo(31.225)
      expect(result.coordinates?.longitude).toBeCloseTo(121.472222)
      expect(coordinateLabel(result.coordinates!)).toBe('31.22500, 121.47222')
    }
  })
  it('拒绝无效日历、时间、GPS 分母及畸形偏移', () => {
    for (const date of ['2001:02:30 12:34:56', '2001:07:06 24:34:56', '2001:07:06 12:60:56'])
      expect(readPhotoMetadata(new Uint8Array([255, 216, ...smartExif(date)])).captureDate).toBeUndefined()
    const broken = smartJpeg()
    new DataView(broken.buffer).setUint32(2 + 4 + 6 + 134, 0, true)
    expect(readPhotoMetadata(broken).coordinates).toBeUndefined()
    const malicious = smartJpeg()
    new DataView(malicious.buffer).setUint32(2 + 4 + 6 + 4, 0xfffffff0, true)
    expect(readPhotoMetadata(malicious)).toEqual({})
    for (let i = 0; i < smartJpeg().length; i++) expect(() => readPhotoMetadata(smartJpeg().slice(0, i))).not.toThrow()
  })
  it('识别 PNG eXIf 和 WebP EXIF，不回退文件修改时间', () => {
    const tiff = smartExif().slice(10)
    const png = new Uint8Array(8 + 12 + tiff.length)
    png.set([137, 80, 78, 71, 13, 10, 26, 10])
    new DataView(png.buffer).setUint32(8, tiff.length)
    png.set([101, 88, 73, 102], 12); png.set(tiff, 16)
    expect(readPhotoMetadata(png).captureDate).toBe('2001-07-06')
    const webp = new Uint8Array(20 + tiff.length)
    webp.set(new TextEncoder().encode('RIFF'), 0); webp.set(new TextEncoder().encode('WEBPEXIF'), 8)
    new DataView(webp.buffer).setUint32(16, tiff.length, true); webp.set(tiff, 20)
    expect(readPhotoMetadata(webp).coordinates?.latitude).toBeCloseTo(31.225)
    expect(readPhotoMetadata(new Uint8Array([1, 2]))).toEqual({})
  })
  it('HTTP 环境也计算相同原文件指纹，发现不同文件名的重复', async () => {
    vi.stubGlobal('crypto', {})
    const first = await inspectPhotoImport(new File([new Uint8Array(smartJpeg()).buffer], 'a.jpg'))
    const second = await inspectPhotoImport(new File([new Uint8Array(smartJpeg()).buffer], 'b.jpg'))
    expect(first.fingerprint).toMatch(/^[a-f0-9]{64}$/)
    expect(second.fingerprint).toBe(first.fingerprint)
  })
})

describe('摘要和重复提示', () => {
  it('抽取现有事实、去重、限长，生成候选不会更改正文', () => {
    const source = { title: '周末出行', body: '在杭州东站等车。午餐 35 元。在杭州东站等车。', occurredOn: '2001-07-06', location: '杭州东站' }
    const summary = suggestRecordSummary(source)
    expect(summary).toContain('2001-07-06')
    expect(summary).toContain('杭州东站')
    expect(source.body).toBe('在杭州东站等车。午餐 35 元。在杭州东站等车。')
    expect([...suggestRecordSummary({ ...source, body: '字'.repeat(500) })].length).toBeLessThanOrEqual(180)
    expect(suggestRecordSummary({ ...source, body: '' })).toBe('')
    expect(appendConfirmedText(source.body, summary, '摘要')).toContain('摘要：')
    expect(() => appendConfirmedText('字'.repeat(9990), '太长'.repeat(30), '摘要')).toThrow('10000')
    expect(() => appendConfirmedText('', ' ', '照片文字')).toThrow('检查')
  })
  it('相似照片只返回提示依据，拒绝无效指纹', () => {
    expect(similarPhotoHashes('1234567890abcdef', '1234567890abcdee')).toBe(true)
    expect(similarPhotoHashes('0000000000000000', 'ffffffffffffffff')).toBe(false)
    expect(similarPhotoHashes(undefined, 'wrong')).toBe(false)
  })
})

describe('本机 OCR 边界', () => {
  it('取消任务和过大文件不会创建 worker', async () => {
    const worker = vi.fn(); vi.stubGlobal('Worker', worker)
    const controller = new AbortController(); controller.abort()
    await expect(recognizePhotoText(new Blob(['x']), { signal: controller.signal })).rejects.toHaveProperty('name', 'AbortError')
    await expect(recognizePhotoText({ size: 33 * 1024 * 1024 } as Blob)).rejects.toThrow('32 MB')
    expect(worker).not.toHaveBeenCalled()
  })
  it('worker 显式禁止第三方资源，候选只在确认按钮中写入正文', () => {
    const wrapper = readFileSync(new URL('../../public/ocr/v7/local-worker.js', import.meta.url), 'utf8')
    expect(wrapper).toContain('url.origin !== self.location.origin')
    const component = readFileSync(new URL('../components/SmartOrganization.vue', import.meta.url), 'utf8')
    expect(component).toContain('确认将摘要加入正文')
    expect(component).toContain('确认将识别文字加入正文')
    expect(component).toContain('onBeforeUnmount')
  })
})
