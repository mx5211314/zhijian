import { describe, expect, it } from 'vitest'
import type { CreatePost, Media } from '../types'
import type { LocalDraft, PendingPhoto } from './local-drafts'
import { otherDraftCount, oversizedPhotos, publishBlockers } from './publish-preflight'

const content: CreatePost = {
  kind: 'NOTE',
  visibility: 'SELF',
  title: '标题',
  body: '正文',
  timeLabel: '',
  location: '',
  linkUrl: '',
  mediaIds: [],
}
const current: LocalDraft = {
  id: 'current',
  ownerId: 1,
  mode: 'draft',
  remoteId: 8,
  revision: 0,
  content,
  images: [],
  photos: [],
  baseline: '',
  updatedAt: 1,
  dirty: true,
}
function blockers(changes: Partial<CreatePost>, uploading = false) {
  return publishBlockers({
    content: { ...content, ...changes },
    circles: [
      { id: 1, status: 'ACTIVE' },
      { id: 2, status: 'ARCHIVED' },
    ],
    uploading,
  })
}
describe('发布前检查规则', () => {
  it('仅自己可见无需选择圈子，日常分享保持标题可选', () => {
    expect(blockers({ title: '   ' })).toEqual([])
  })
  it.each([undefined, 0, -1, NaN, 1.5])('圈内范围拒绝未选择或无效圈子 %s', (circleId) => {
    expect(blockers({ visibility: 'CIRCLE', circleId }).join()).toContain('尚未选择圈子')
  })
  it('可用圈子通过，归档和已移除圈子阻止提交', () => {
    expect(blockers({ visibility: 'CIRCLE', circleId: 1 })).toEqual([])
    for (const circleId of [2, 3])
      expect(blockers({ visibility: 'CIRCLE', circleId }).join()).toContain('已不可用或已归档')
  })
  it('同时收集正文、共同记录标题和上传中的问题', () => {
    expect(blockers({ kind: 'MEMORY', title: '  ', body: '\n ' }, true)).toHaveLength(3)
  })
  it('自定义检查仍校验链接协议与格式', () => {
    expect(blockers({ linkUrl: 'https://example.com/path' })).toEqual([])
    for (const linkUrl of ['无效地址', 'javascript:alert(1)', 'https://a:b@example.com'])
      expect(blockers({ linkUrl }).join()).toContain('链接地址格式不正确')
  })
  it('草稿去重、排除当前及其他账号，编辑记录与同 ID 草稿不混淆', () => {
    const local = [
      { ...current, id: 'copy' },
      { ...current, id: 'other-copy', remoteId: 9 },
      { ...current, id: 'new', remoteId: undefined },
      { ...current, id: 'clean', remoteId: undefined, dirty: false },
      { ...current, id: 'foreign', ownerId: 2 },
      { ...current, id: 'edit', mode: 'edit' as const },
    ]
    expect(otherDraftCount([{ id: 8 }, { id: 9 }], local, current)).toBe(3)
    expect(otherDraftCount([{ id: 8 }], [], { ...current, mode: 'edit' })).toBe(1)
    expect(otherDraftCount([{ id: 8 }], [current], { ...current, mode: 'new' })).toBe(0)
  })
  it('恢复的超大本机文件、过大像素及损坏图片均阻止发布', async () => {
    const photo = (file: Blob): PendingPhoto => ({ id: 'p', name: '照片.png', file })
    const big = new Blob([new Uint8Array(8 * 1024 * 1024 + 1)])
    expect((await oversizedPhotos([], [photo(big)])).join()).toContain('超过 8 MB')
    expect((await oversizedPhotos([{ width: 20000, height: 1 } as Media], [])).join()).toContain(
      '16384px',
    )
    expect((await oversizedPhotos([], [photo(new Blob(['broken']))])).join()).toContain('无法发布')
  })
  it('合规图片通过，像素超限的 PNG 被识别', async () => {
    const bytes = new Uint8Array(32)
    bytes.set([137, 80, 78, 71, 13, 10, 26, 10])
    bytes.set([73, 72, 68, 82], 12)
    const view = new DataView(bytes.buffer)
    view.setUint32(16, 120)
    view.setUint32(20, 80)
    const photo = (): PendingPhoto => ({ id: 'p', name: '照片.png', file: new Blob([bytes]) })
    expect(await oversizedPhotos([], [photo()])).toEqual([])
    view.setUint32(16, 6000)
    view.setUint32(20, 5000)
    expect((await oversizedPhotos([], [photo()])).join()).toContain('2500 万像素')
    view.setUint32(16, 10000)
    view.setUint32(20, 10000)
    expect((await oversizedPhotos([], [photo()])).join()).toContain('像素过大')
  })
})
