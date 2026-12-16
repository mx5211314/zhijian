import type { Post } from '../types'

/** 只从已授权的当前列表取照片，失败或换范围时不继续用旧列表做首页展示。 */
export function galleryPhotos(posts: readonly Post[], valid: boolean): Post[] {
  return valid ? posts.filter((post) => post.images.length > 0) : []
}

/** 选中项已不在列表时回到当前第一项，不缓存整个记录对象。 */
export function galleryIndex(posts: readonly Post[], selectedId?: number): number {
  return Math.max(
    0,
    posts.findIndex((post) => post.id === selectedId),
  )
}
