import { describe, expect, it } from 'vitest'
import { avatarText } from './avatar-label'

describe('文字头像', () => {
  it.each([['Xin', 'Xi'], ['阿寻', '阿寻'], ['小朋友们', '小朋'], ['Lily', 'Li'], ['😊', '😊'], ['👨‍👩‍👧‍👦', '👨‍👩‍👧‍👦']])('昵称 %s 最多显示两个识别字', (name, shown) => {
    expect(avatarText(name).text).toBe(shown)
  })
  it('英文长昵称从开头缩写，不再截取末尾', () => {
    expect(avatarText('Christopher').text).toBe('Ch')
    expect(avatarText('很长的中文昵称').text).toBe('很长')
  })
  it('清理首尾空白且字号稳定，不切半个组合字符', () => {
    expect(avatarText('  Xin  ').text).toBe('Xi')
    expect(avatarText('   ').text).toBe('你')
    expect(avatarText('一二三四').scale).toBe(avatarText('小林').scale)
    expect((36 - 4) * avatarText('一二三四').scale).toBeGreaterThanOrEqual(11)
    expect(avatarText('👨‍👩‍👧‍👦朋友').text).toBe('👨‍👩‍👧‍👦朋')
    expect(avatarText('e\u0301clair').text).toBe('e\u0301c')
  })
})
