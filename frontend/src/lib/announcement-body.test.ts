import { describe, expect, it } from 'vitest'
import { announcementBlocks } from './announcement-body'

describe('公告纯文本阅读排版', () => {
  it('把连续项目符号组成列表，保留前后说明段落', () => {
    expect(announcementBlocks('说明\r\n第二行\r\n\r\n• 第一项\r\n• 第二项\r\n\r\n结束。')).toEqual([
      { kind: 'paragraph', lines: ['说明', '第二行'] },
      { kind: 'list', lines: ['第一项', '第二项'] },
      { kind: 'paragraph', lines: ['结束。'] },
    ])
  })
  it('HTML 和非项目符号前缀原样作为文本保留', () => {
    expect(announcementBlocks('<img src=x onerror=alert(1)>\n-1 温度\n普通内容')).toEqual([
      { kind: 'paragraph', lines: ['<img src=x onerror=alert(1)>', '-1 温度', '普通内容'] },
    ])
    expect(announcementBlocks('')).toEqual([])
  })
})
