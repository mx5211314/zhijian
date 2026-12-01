import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  BUILT_IN_MEMORY_TEMPLATES,
  MEMORY_TEMPLATE_PROMPT_LIMIT,
  MEMORY_TEMPLATE_STORAGE_LIMIT,
  deleteMemoryTemplate,
  formatMemoryTemplateBody,
  matchMemoryTemplateBody,
  parseMemoryTemplateBody,
  readMemoryTemplates,
  removeMemoryTemplateHeading,
  saveMemoryTemplate,
} from './memory-templates'

function storage() {
  const values = new Map<string, string>()
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    values,
  }
}

afterEach(() => vi.unstubAllGlobals())

describe('记忆创作模板', () => {
  it('内置模板有四种分类，问答格式可往返且答案换行和空行不丢失', () => {
    expect(BUILT_IN_MEMORY_TEMPLATES).toHaveLength(4)
    const template = BUILT_IN_MEMORY_TEMPLATES[0]!
    const answers = template.prompts.map(
      (_, index) => '第 ' + (index + 1) + ' 个回答\n第二行\n\n段落',
    )
    const body = formatMemoryTemplateBody(template, answers)
    expect(parseMemoryTemplateBody(body, template)).toEqual(answers)
    expect(matchMemoryTemplateBody(body, BUILT_IN_MEMORY_TEMPLATES)?.template.id).toBe(template.id)
    expect(removeMemoryTemplateHeading(body, template)).toContain(
      template.prompts[0] + '：' + answers[0],
    )
  })

  it('自定义模板按账号隔离，名称去重，重读和删除使用稳定身份', () => {
    const local = storage()
    vi.stubGlobal('localStorage', local)
    const saved = saveMemoryTemplate(1, {
      name: '我们的周末',
      prompts: ['去了哪里？', '最喜欢什么？'],
    })
    expect(saved).toHaveLength(1)
    expect(readMemoryTemplates(1)).toEqual(saved)
    expect(readMemoryTemplates(2)).toEqual([])
    expect(() => saveMemoryTemplate(1, { name: ' 我们的周末 ', prompts: ['另一题'] })).toThrow(
      '名称已经使用',
    )
    const reloaded = readMemoryTemplates(1)
    expect(deleteMemoryTemplate(1, reloaded[0]!.id)).toEqual([])
    expect(readMemoryTemplates(1)).toEqual([])
  })

  it('验证模板配额、问题数量、名称长度，并忽略损坏 / 重复存储项', () => {
    vi.stubGlobal('localStorage', storage())
    expect(() => saveMemoryTemplate(1, { name: ' ', prompts: ['问题'] })).toThrow()
    expect(() => saveMemoryTemplate(1, { name: '问题', prompts: [] })).toThrow()
    for (let index = 0; index < MEMORY_TEMPLATE_STORAGE_LIMIT; index++)
      saveMemoryTemplate(2, { name: '自定义 ' + index, prompts: ['问题'] })
    expect(() => saveMemoryTemplate(2, { name: '额外', prompts: ['问题'] })).toThrow('最多保存')
    const local = storage()
    local.setItem(
      'between:memory-templates:v1:3',
      JSON.stringify([
        { name: '有效', prompts: ['题目'], id: 'attacker-controlled' },
        { name: '有效', prompts: ['重复'] },
        { name: '旅行记录', prompts: ['内置冲突'] },
        { name: '超长'.repeat(50), prompts: ['题目'.repeat(50)] },
        null,
      ]),
    )
    vi.stubGlobal('localStorage', local)
    const loaded = readMemoryTemplates(3)
    expect(loaded).toHaveLength(2)
    expect(loaded[0]!.id).not.toBe('attacker-controlled')
    expect(loaded[1]!.name).toHaveLength(32)
    expect(loaded[1]!.prompts[0]).toHaveLength(48)
    expect(MEMORY_TEMPLATE_PROMPT_LIMIT).toBe(8)
  })

  it('存储不可用或 JSON 损坏时不阻断普通写作', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => '{',
      setItem: () => {
        throw new Error('quota')
      },
    })
    expect(readMemoryTemplates(4)).toEqual([])
    expect(() => saveMemoryTemplate(4, { name: '草稿提纲', prompts: ['问题'] })).toThrow('quota')
    vi.stubGlobal('localStorage', undefined)
    expect(readMemoryTemplates(4)).toEqual([])
  })
})
