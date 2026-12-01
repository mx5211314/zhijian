const WIDTHS = [160, 320, 640, 960, 1280] as const

/** 只给本站私有图片生成变体，公开分享、外部地址和本地草稿保持原协议。 */
export function imageVariant(url: string, width = 640): string {
  const selected = WIDTHS.find((candidate) => candidate >= width) ?? 1280
  const cover = /^\/images\/(mountain|forest|coast|table|city|night)[.]jpg$/.exec(url)
  if (cover) return `/images/responsive/${cover[1]}-${selected}.jpg`
  if (!/^\/api\/media\/[a-zA-Z0-9-]+$/.test(url)) return url
  return `${url}?width=${selected}`
}

export function imageSources(url: string, originalWidth?: number): string | undefined {
  if (imageVariant(url) === url) return undefined
  // 最后一个候选覆盖原始宽度，避免多个相同实际尺寸冒充不同的像素密度。
  const widths =
    originalWidth && originalWidth > 0
      ? WIDTHS.filter((_, index) => index === 0 || WIDTHS[index - 1]! < originalWidth)
      : WIDTHS
  return widths
    .map((width) => `${imageVariant(url, width)} ${Math.min(width, originalWidth || width)}w`)
    .join(', ')
}

type PhotoRef = { id: string; postId: number }
type ResolvedPhoto = { id: string; url: string }
type Entry = { controller: AbortController; original?: string; url?: string }

export function canPreloadImages(): boolean {
  if (typeof navigator === 'undefined') return false
  const connection = (
    navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string }
    }
  ).connection
  return !connection?.saveData && !['slow-2g', '2g'].includes(connection?.effectiveType ?? '')
}

/** 最多保留当前和相邻两张；blob 仅用于已重新鉴权的查看器，不跨弹窗持久化。 */
export class NeighborImagePreloader {
  private entries = new Map<string, Entry>()

  retain(ids: string[]) {
    for (const [id, entry] of this.entries) {
      if (ids.includes(id)) continue
      this.entries.delete(id)
      entry.controller.abort()
      if (entry.url) URL.revokeObjectURL(entry.url)
    }
  }

  clear() {
    this.retain([])
  }

  get(id: string, original: string): string | undefined {
    const entry = this.entries.get(id)
    return entry?.original === original ? entry.url : undefined
  }

  async preload(
    photos: PhotoRef[],
    resolve: (photo: PhotoRef, signal: AbortSignal) => Promise<ResolvedPhoto | undefined>,
  ) {
    if (!canPreloadImages()) return
    await Promise.all(
      photos.slice(0, 2).map(async (photo) => {
        if (this.entries.has(photo.id)) return
        const entry: Entry = { controller: new AbortController() }
        this.entries.set(photo.id, entry)
        try {
          const verified = await resolve(photo, entry.controller.signal)
          if (!verified || entry.controller.signal.aborted) throw new Error('照片已不可用')
          const response = await fetch(verified.url, {
            signal: entry.controller.signal,
            credentials: 'same-origin',
            cache: 'no-store',
          })
          if (!response.ok) throw new Error('预加载失败')
          if (Number(response.headers?.get('content-length')) > 8 * 1024 * 1024)
            throw new Error('超过预加载限制')
          const blob = await response.blob()
          if (
            entry.controller.signal.aborted ||
            !blob.type.startsWith('image/') ||
            !blob.size ||
            blob.size > 8 * 1024 * 1024
          )
            throw new Error('取消或超过预加载限制')
          entry.original = verified.url
          entry.url = URL.createObjectURL(blob)
        } catch {
          if (this.entries.get(photo.id) === entry) this.entries.delete(photo.id)
        }
      }),
    )
  }
}
