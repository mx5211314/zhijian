import { describe, expect, it } from 'vitest'
import { highlightedParts, mediaCaptions, movePhoto, searchExcerpt } from './content-organization'
import { contentFromRemote, contentSignature } from './local-drafts'
import type { CreatePost, Media, Post } from '../types'

describe('内容整理', () => {
  it('英文大小写不影响高亮，保留原始大小写且正则字符只按字面处理', () => {
    expect(highlightedParts('Vue vue VUE [a]+', 'vUe').filter(p => p.match).map(p => p.text)).toEqual(['Vue', 'vue', 'VUE'])
    expect(highlightedParts('[a]+ 与 aaaa', '[a]+').filter(p => p.match)).toEqual([{ text: '[a]+', match: true }])
    expect(highlightedParts('', 'x')).toEqual([{ text: '', match: false }])
  })
  it('长正文摘要包含首个命中，未搜索时保留原文', () => {
    const text = '很长的前文'.repeat(100) + '海风里的Vue故事' + '后文'.repeat(200)
    const excerpt = searchExcerpt(text, 'vue')
    expect(excerpt).toContain('Vue')
    expect(excerpt.startsWith('…')).toBe(true)
    expect(excerpt.endsWith('…')).toBe(true)
    expect(excerpt.length).toBeLessThanOrEqual(242)
    expect(searchExcerpt(text)).toBe(text)
    expect(searchExcerpt(text, '不存在')).toBe(text)
  })
  it('按字面高亮所有命中，HTML 与正则符号只作为文本保留', () => {
    const text = '<img onerror=alert(1)>.* 和 <img onerror=alert(1)>.*'
    const parts = highlightedParts(text, '<img onerror=alert(1)>.*')
    expect(parts.map((part) => part.text).join('')).toBe(text)
    expect(parts.filter((part) => part.match)).toHaveLength(2)
    expect(highlightedParts('100%_! 和 100xx', '%_!')).toEqual([
      { text: '100', match: false },
      { text: '%_!', match: true },
      { text: ' 和 100xx', match: false },
    ])
  })
  it('空关键词不标记，连续命中不漏字，未命中保留全文', () => {
    expect(highlightedParts('海海', '海')).toEqual([
      { text: '海', match: true },
      { text: '海', match: true },
    ])
    expect(highlightedParts('海风', ' ')).toEqual([{ text: '海风', match: false }])
    expect(highlightedParts('海风', '山')).toEqual([{ text: '海风', match: false }])
  })
  it('照片移动保留说明和标识，不修改输入数组，越界保持原顺序', () => {
    const images = [
      { id: 'a', caption: '海' },
      { id: 'b', caption: '山' },
      { id: 'c', caption: '路' },
    ]
    expect(movePhoto(images, 2, 0)).toEqual([images[2], images[0], images[1]])
    expect(movePhoto(images, 0, 2)).toEqual([images[1], images[2], images[0]])
    expect(movePhoto(images, -1, 0)).toEqual(images)
    expect(movePhoto(images, 0, 3)).toEqual(images)
    expect(images.map((image) => image.id)).toEqual(['a', 'b', 'c'])
  })
  it('说明只提交当前照片，显式空值可清空旧说明', () => {
    const images = [
      { id: 'a', caption: '' },
      { id: 'b', caption: '<b>文本</b>' },
      { id: 'c' },
    ] as Media[]
    expect(mediaCaptions(images)).toEqual({ a: '', b: '<b>文本</b>', c: '' })
  })
  it('草稿签名包含照片说明和顺序，忽略无关说明键', () => {
    const content: CreatePost = {
      kind: 'NOTE',
      visibility: 'SELF',
      title: '',
      body: '正文',
      timeLabel: '',
      location: '',
      linkUrl: '',
      mediaIds: ['a', 'b'],
      mediaCaptions: { a: '海', b: '' },
    }
    expect(contentSignature(content)).not.toBe(
      contentSignature({ ...content, mediaIds: ['b', 'a'] }),
    )
    expect(contentSignature(content)).not.toBe(
      contentSignature({ ...content, mediaCaptions: { a: '山' } }),
    )
    expect(contentSignature(content)).toBe(
      contentSignature({ ...content, mediaCaptions: { a: '海', outside: '不可提交' } }),
    )
  })
  it('恢复云端草稿时从照片提取说明和展示顺序', () => {
    const source = {
      kind: 'MEMORY',
      visibility: 'SELF',
      title: '旅行',
      body: '正文',
      images: [
        { id: 'b', caption: '海' },
        { id: 'a', caption: '' },
      ],
    } as Post
    expect(contentFromRemote(source)).toEqual(
      expect.objectContaining({ mediaIds: ['b', 'a'], mediaCaptions: { b: '海', a: '' } }),
    )
  })
})
