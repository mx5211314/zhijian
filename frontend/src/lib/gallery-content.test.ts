import { describe, expect, it } from 'vitest'
import type { Post } from '../types'
import { galleryIndex, galleryPhotos } from './gallery-content'

function post(id: number, photos = 1): Post {
  return {
    id,
    author: { id: 1, username: 'demo', displayName: '朋友', avatarColor: 'sage', bio: '' },
    circleId: 1,
    circleName: '我们几个',
    kind: 'NOTE',
    visibility: 'CIRCLE',
    title: '小事' + id,
    body: '',
    timeLabel: '',
    location: '',
    linkUrl: '',
    createdAt: '2026-12-16T08:00:00',
    updatedAt: '2026-12-16T08:00:00',
    revision: 0,
    images: Array.from({ length: photos }, (_, n) => ({
      id: String(id * 10 + n),
      url: '/api/media/' + id,
      caption: '',
      width: 1200,
      height: 800,
    })),
    reactionCount: 0,
    commentCount: 0,
    contributionCount: 0,
    reacted: false,
    bookmarked: false,
    canDelete: false,
    canEdit: false,
    canInteract: true,
  }
}
describe('当前授权列表的照片画廊', () => {
  it('只选择有照片的记录，并保持接口顺序与对象身份', () => {
    const rows = [post(1, 0), post(2), post(3, 2)]
    const photos = galleryPhotos(rows, true)
    expect(photos.map((row) => row.id)).toEqual([2, 3])
    expect(photos[0]).toBe(rows[1])
    expect(rows).toHaveLength(3)
  })
  it('列表失败、筛选切换或失权时，不使用旧照片', () => {
    expect(galleryPhotos([post(1)], false)).toEqual([])
    expect(galleryIndex(galleryPhotos([post(1)], false), 1)).toBe(0)
  })
  it('空列表与纯文字记录没有虚构照片', () => {
    expect(galleryPhotos([], true)).toEqual([])
    expect(galleryPhotos([post(1, 0)], true)).toEqual([])
  })
  it('选中项按 id 追随当前数据，不保留旧记录副本', () => {
    const rows = [post(3), post(7)]
    expect(galleryIndex(rows, 7)).toBe(1)
    expect(galleryIndex(rows.slice(0, 1), 7)).toBe(0)
    expect(galleryIndex(rows)).toBe(0)
    expect(galleryIndex([], 7)).toBe(0)
  })
})
