import { describe, expect, it } from 'vitest'
import { avatarText } from './avatar-label'

describe('文字头像', () => {
  it.each(['Xin', '阿寻', '小朋友们', 'Lily', '😊', '👨‍👩‍👧‍👦'])('短昵称 %s 完整显示', (name) => {
    expect(avatarText(name).text).toBe(name)
  })
  it('英文长昵称从开头缩写，不再截取末尾', () => {
    expect(avatarText('Christopher').text).toBe('Chr')
    expect(avatarText('很长的中文昵称').text).toBe('很长')
  })
  it('空白和字符数影响字体，不切半个组合字符', () => {
    expect(avatarText('  Xin  ').text).toBe('Xin')
    expect(avatarText('   ').text).toBe('你')
    expect(avatarText('一二三四').scale).toBeLessThan(avatarText('小林').scale)
    expect(avatarText('👨‍👩‍👧‍👦朋友').text).toBe('👨‍👩‍👧‍👦朋友')
  })
})
