import { readPhotoMetadata, type PhotoMetadata } from './photo-metadata'
import { photoPerceptualHash } from './photo-fingerprint'
export const IMAGE_ACCEPT =
  'image/jpeg,image/png,image/webp,image/gif,image/bmp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.gif,.bmp,.heic,.heif'
export const MAX_SOURCE_BYTES = 32 * 1024 * 1024
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024
export const MAX_PIXELS = 40_000_000
export const MAX_EDGE = 16384

type ImageInfo = { type: string; width: number; height: number }

/** 兼容原有日期调用，完整时间和 GPS 仍只留在本机。 */
export function extractCaptureDate(bytes: Uint8Array): string | undefined {
  return readPhotoMetadata(bytes).captureDate
}

export interface PhotoInspection extends PhotoMetadata {
  fingerprint?: string
  perceptualHash?: string
}

export async function inspectPhotoImport(file: File): Promise<PhotoInspection> {
  if (!file.size || file.size > MAX_SOURCE_BYTES) return {}
  const bytes = new Uint8Array(await file.arrayBuffer())
  let fingerprint: string | undefined
  try {
    if (globalThis.crypto?.subtle) {
      const digest = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes))
      fingerprint = Array.from(digest, value => value.toString(16).padStart(2, '0')).join('')
    } else {
      const { sha256 } = await import('@noble/hashes/sha2.js')
      fingerprint = Array.from(sha256(bytes), value => value.toString(16).padStart(2, '0')).join('')
    }
  } catch {
    // 指纹失败不阻止照片导入。
  }
  let perceptualHash: string | undefined
  try {
    inspectImage(bytes)
    perceptualHash = await photoPerceptualHash(file)
  } catch {
    // 后续上传校验负责解释损坏文件；元数据解析本身仍可独立测试。
  }
  return { ...readPhotoMetadata(bytes), fingerprint, perceptualHash }
}
export function inspectImage(bytes: Uint8Array): ImageInfo {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const text = (start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end))
  let info: ImageInfo | undefined
  if (bytes.length >= 24 && text(0, 8) === '\x89PNG\r\n\x1a\n' && text(12, 16) === 'IHDR') {
    info = { type: 'image/png', width: view.getUint32(16), height: view.getUint32(20) }
  } else if (bytes.length >= 10 && ['GIF87a', 'GIF89a'].includes(text(0, 6))) {
    info = { type: 'image/gif', width: view.getUint16(6, true), height: view.getUint16(8, true) }
  } else if (bytes.length >= 26 && text(0, 2) === 'BM') {
    const header = view.getUint32(14, true)
    info =
      header === 12
        ? { type: 'image/bmp', width: view.getUint16(18, true), height: view.getUint16(20, true) }
        : {
            type: 'image/bmp',
            width: view.getInt32(18, true),
            height: Math.abs(view.getInt32(22, true)),
          }
  } else if (bytes.length >= 30 && text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') {
    const chunk = text(12, 16)
    const uint24 = (at: number) => bytes[at]! + (bytes[at + 1]! << 8) + (bytes[at + 2]! << 16)
    if (chunk === 'VP8X')
      info = { type: 'image/webp', width: uint24(24) + 1, height: uint24(27) + 1 }
    if (chunk === 'VP8L' && bytes[20] === 0x2f) {
      const bits = view.getUint32(21, true)
      info = {
        type: 'image/webp',
        width: (bits & 0x3fff) + 1,
        height: ((bits >>> 14) & 0x3fff) + 1,
      }
    }
    if (chunk === 'VP8 ' && bytes[23] === 0x9d && bytes[24] === 1 && bytes[25] === 0x2a)
      info = {
        type: 'image/webp',
        width: view.getUint16(26, true) & 0x3fff,
        height: view.getUint16(28, true) & 0x3fff,
      }
  } else if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let at = 2
    while (at + 3 < bytes.length) {
      if (bytes[at++] !== 0xff) break
      while (bytes[at] === 0xff) at++
      const marker = bytes[at++]!
      if (marker === 0xda || marker === 0xd9) break
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue
      if (at + 2 > bytes.length) break
      const length = view.getUint16(at)
      if (length < 2 || at + length > bytes.length) break
      if (
        [0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(
          marker,
        ) &&
        length >= 8
      ) {
        info = { type: 'image/jpeg', width: view.getUint16(at + 5), height: view.getUint16(at + 3) }
        break
      }
      at += length
    }
  }
  if (!info) {
    if (
      bytes.length >= 12 &&
      text(4, 8) === 'ftyp' &&
      /heic|heix|hevc|hevx|mif1|msf1/.test(text(8, Math.min(bytes.length, 64)))
    )
      throw new Error('当前浏览器无法安全处理 HEIC / HEIF，请先转换为 JPG 或 PNG 后再上传。')
    throw new Error('请选择有效的 JPG、PNG、WebP、GIF 或 BMP 图片，不支持 SVG 等文件。')
  }
  if (
    info.width <= 0 ||
    info.height <= 0 ||
    info.width > MAX_EDGE ||
    info.height > MAX_EDGE ||
    info.width * info.height > MAX_PIXELS
  )
    throw new Error('照片像素过大（最多 4000 万像素、单边 16384px），请先缩小图片。')
  return info
}

async function decode(
  blob: Blob,
): Promise<{ source: CanvasImageSource; width: number; height: number; release: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' })
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        release: () => bitmap.close(),
      }
    } catch {
      // 某些浏览器的 ImageBitmap 不支持 GIF / BMP，改用同样自动应用方向的图片元素。
    }
  }
  const url = URL.createObjectURL(blob)
  const image = new Image()
  image.src = url
  try {
    await image.decode()
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      release: () => URL.revokeObjectURL(url),
    }
  } catch {
    URL.revokeObjectURL(url)
    throw new Error('浏览器无法解码这张照片，文件可能损坏，请转换为 JPG 或 PNG 后重试。')
  }
}

export async function prepareImageUpload(file: File): Promise<File> {
  if (!file.size) throw new Error('照片文件为空，请重新选择。')
  if (file.size > MAX_SOURCE_BYTES) throw new Error('原始照片超过 32 MB，请先缩小后再上传。')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const info = inspectImage(bytes)
  // 文件头决定解码类型，不依赖相册或系统可能遗漏、误报的 MIME。
  const decoded = await decode(new Blob([bytes], { type: info.type }))
  const canvas = document.createElement('canvas')
  try {
    if (
      !decoded.width ||
      !decoded.height ||
      decoded.width > MAX_EDGE ||
      decoded.height > MAX_EDGE ||
      decoded.width * decoded.height > MAX_PIXELS
    )
      throw new Error('解码后的照片像素过大，请先缩小图片。')
    const scale = Math.min(1, 2560 / Math.max(decoded.width, decoded.height))
    let width = Math.max(1, Math.round(decoded.width * scale))
    let height = Math.max(1, Math.round(decoded.height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('浏览器无法处理照片，请换一个浏览器重试。')
    const encode = (type: string, quality?: number) =>
      new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (blob) => (blob ? resolve(blob) : reject(new Error('照片转换失败，请重新选择。'))),
          type,
          quality,
        )
      })
    let type = info.type === 'image/jpeg' || info.type === 'image/bmp' ? 'image/jpeg' : 'image/png'
    for (let attempt = 0; attempt < 6; attempt++) {
      canvas.width = width
      canvas.height = height
      if (type === 'image/jpeg') {
        context.fillStyle = '#ffffff'
        context.fillRect(0, 0, width, height)
      }
      context.drawImage(decoded.source, 0, 0, width, height)
      const blob = await encode(type, Math.max(0.55, 0.88 - attempt * 0.07))
      if (blob.size <= MAX_UPLOAD_BYTES) {
        const base = file.name.replace(/\.[^.]*$/, '') || 'photo'
        return new File([blob], base + (blob.type === 'image/png' ? '.png' : '.jpg'), {
          type: blob.type,
          lastModified: file.lastModified,
        })
      }
      type = 'image/jpeg'
      width = Math.max(1, Math.round(width * 0.8))
      height = Math.max(1, Math.round(height * 0.8))
    }
    throw new Error('照片压缩后仍超过 8 MB，请先缩小图片后重试。')
  } finally {
    decoded.release()
    canvas.width = canvas.height = 0
  }
}
