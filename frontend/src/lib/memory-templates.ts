export interface MemoryTemplate {
  id: string
  name: string
  prompts: string[]
}

export const MEMORY_TEMPLATE_STORAGE_LIMIT = 12
export const MEMORY_TEMPLATE_PROMPT_LIMIT = 8
const STORAGE_PREFIX = 'between:memory-templates:v1:'

export const BUILT_IN_MEMORY_TEMPLATES: MemoryTemplate[] = [
  {
    id: 'travel',
    name: '旅行记录',
    prompts: [
      '从哪里出发、什么时候出发？',
      '和谁一起去？',
      '去了哪里、看到了什么？',
      '想配哪些照片？',
      '这趟旅行带给你什么感受？',
    ],
  },
  {
    id: 'gathering',
    name: '聚会记录',
    prompts: [
      '聚会是什么时候？',
      '在哪里相聚？',
      '都有哪些人参加？',
      '那天一起做了什么？',
      '哪个瞬间最让你难忘？',
    ],
  },
  {
    id: 'occasion',
    name: '生日 / 纪念日',
    prompts: [
      '今天在庆祝谁的生日或什么纪念日？',
      '大家在哪里、怎样庆祝？',
      '有哪些人在身边？',
      '收到的祝福或最珍贵的细节是什么？',
      '此刻最想对大家说什么？',
    ],
  },
  {
    id: 'that-day',
    name: '那天发生了什么',
    prompts: [
      '那天大约是什么时候？',
      '你在哪里、和谁在一起？',
      '事情是怎么开始的？',
      '后来发生了什么？',
      '你现在还记得当时的什么感受或细节？',
    ],
  },
]

function usableStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage
  } catch {
    return undefined
  }
}

function normalizedTemplate(value: unknown, id: string): MemoryTemplate | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const candidate = value as Partial<MemoryTemplate>
  if (typeof candidate.name !== 'string' || !Array.isArray(candidate.prompts)) return undefined
  const name = candidate.name.trim().slice(0, 32)
  const prompts = candidate.prompts
    .filter((prompt): prompt is string => typeof prompt === 'string')
    .map((prompt) => prompt.trim().slice(0, 48))
    .filter(Boolean)
    .slice(0, MEMORY_TEMPLATE_PROMPT_LIMIT)
  if (!name || prompts.length < 1) return undefined
  return { id, name, prompts }
}

function storedTemplates(templates: MemoryTemplate[]): string {
  return JSON.stringify(templates.map(({ id, name, prompts }) => ({ id, name, prompts })))
}

function storageKey(userId: number): string | undefined {
  return Number.isSafeInteger(userId) && userId > 0 ? STORAGE_PREFIX + userId : undefined
}

/** 自定义模板只留在当前浏览器中，并以已登录账号隔离。 */
export function readMemoryTemplates(userId: number): MemoryTemplate[] {
  const key = storageKey(userId)
  const storage = usableStorage()
  if (!key || !storage) return []
  try {
    const value: unknown = JSON.parse(storage.getItem(key) ?? '[]')
    if (!Array.isArray(value)) return []
    const seen = new Set(BUILT_IN_MEMORY_TEMPLATES.map((item) => item.name.toLocaleLowerCase()))
    const result: MemoryTemplate[] = []
    for (const [index, item] of value.entries()) {
      if (result.length >= MEMORY_TEMPLATE_STORAGE_LIMIT) break
      const itemId = item && typeof item === 'object' ? (item as { id?: unknown }).id : undefined
      const id =
        typeof itemId === 'string' && /^custom-[a-z0-9-]{1,64}$/.test(itemId)
          ? itemId
          : 'custom-legacy-' + index
      const template = normalizedTemplate(item, id)
      if (!template || seen.has(template.name.toLocaleLowerCase())) continue
      if (result.some((existing) => existing.id === template.id)) continue
      seen.add(template.name.toLocaleLowerCase())
      result.push(template)
    }
    return result
  } catch {
    return []
  }
}

export function saveMemoryTemplate(
  userId: number,
  input: Omit<MemoryTemplate, 'id'>,
): MemoryTemplate[] {
  const key = storageKey(userId)
  const storage = usableStorage()
  const promptsValid =
    Array.isArray(input.prompts) &&
    input.prompts.length >= 1 &&
    input.prompts.length <= MEMORY_TEMPLATE_PROMPT_LIMIT &&
    input.prompts.every(
      (prompt) =>
        typeof prompt === 'string' && prompt.trim().length > 0 && prompt.trim().length <= 48,
    )
  if (
    typeof input.name !== 'string' ||
    !input.name.trim() ||
    input.name.trim().length > 32 ||
    !promptsValid
  )
    throw new Error('模板名称最多 32 字，问题需为 1–8 道且每题不超过 48 字。')
  const template = normalizedTemplate(
    input,
    'custom-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10),
  )
  if (!key || !storage || !template) throw new Error('请填写模板名称和至少一道问题。')
  const current = readMemoryTemplates(userId)
  if (current.length >= MEMORY_TEMPLATE_STORAGE_LIMIT) throw new Error('最多保存 12 个自定义模板。')
  if (
    [...BUILT_IN_MEMORY_TEMPLATES, ...current].some(
      (item) => item.name.toLocaleLowerCase() === template.name.toLocaleLowerCase(),
    )
  )
    throw new Error('这个模板名称已经使用，请换一个名字。')
  const result = [...current, template]
  storage.setItem(key, storedTemplates(result))
  return readMemoryTemplates(userId)
}

export function deleteMemoryTemplate(userId: number, id: string): MemoryTemplate[] {
  const key = storageKey(userId)
  const storage = usableStorage()
  if (!key || !storage) return []
  const result = readMemoryTemplates(userId).filter((template) => template.id !== id)
  storage.setItem(key, storedTemplates(result))
  return readMemoryTemplates(userId)
}

/** 将问答写入普通、易读的正文，以便现有草稿、编辑和发布链路原样保留答案。 */
export function formatMemoryTemplateBody(
  template: Pick<MemoryTemplate, 'name' | 'prompts'>,
  answers: string[],
): string {
  return template.prompts
    .map((prompt, index) => prompt + '\n' + (answers[index] ?? '').trim())
    .join('\n\n')
}

export function parseMemoryTemplateBody(
  body: string,
  template: Pick<MemoryTemplate, 'name' | 'prompts'>,
): string[] | undefined {
  const lines = body.replace(/\r\n/g, '\n').split('\n')
  const answers: string[] = []
  let cursor = 0
  for (let index = 0; index < template.prompts.length; index++) {
    while (cursor < lines.length && !lines[cursor]!.trim()) cursor++
    if (lines[cursor]?.trim() !== template.prompts[index]) return undefined
    cursor++
    const answer: string[] = []
    while (cursor < lines.length && lines[cursor]?.trim() !== template.prompts[index + 1])
      answer.push(lines[cursor++]!)
    while (answer.length && !answer[answer.length - 1]!.trim()) answer.pop()
    answers.push(answer.join('\n'))
  }
  while (cursor < lines.length && !lines[cursor]!.trim()) cursor++
  if (cursor !== lines.length) return undefined
  return answers
}

export function matchMemoryTemplateBody(
  body: string,
  templates: MemoryTemplate[],
): { template: MemoryTemplate; answers: string[] } | undefined {
  for (const template of templates) {
    const answers = parseMemoryTemplateBody(body, template)
    if (answers) return { template, answers }
  }
  return undefined
}

export function removeMemoryTemplateHeading(
  body: string,
  template: Pick<MemoryTemplate, 'name' | 'prompts'>,
): string {
  const answers = parseMemoryTemplateBody(body, template)
  return answers
    ? template.prompts
        .flatMap((prompt, index) =>
          answers[index]?.trim() ? [prompt + '：' + answers[index]!.trim()] : [],
        )
        .join('\n\n')
    : body
}
