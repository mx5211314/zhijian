import type { Media } from '../types'

export function mediaCaptions(images: readonly Media[]): Record<string, string> {
  return Object.fromEntries(images.map((image) => [image.id, image.caption ?? '']))
}

export function movePhoto<T>(items: readonly T[], from: number, to: number): T[] {
  if (from < 0 || to < 0 || from >= items.length || to >= items.length) return [...items]
  const result = [...items]
  const [item] = result.splice(from, 1)
  result.splice(to, 0, item!)
  return result
}

/** 仅拆分纯文本，由 Vue 负责转义，关键词中的 HTML 和正则符号不执行。 */
export function highlightedParts(
  text: string,
  keyword: string,
): { text: string; match: boolean }[] {
  const needle = keyword.trim().slice(0, 100)
  if (!needle) return [{ text, match: false }]
  const result: { text: string; match: boolean }[] = []
  let cursor = 0
  for (const hit of text.matchAll(keywordPattern(needle))) {
    const start = hit.index!
    if (start > cursor) result.push({ text: text.slice(cursor, start), match: false })
    result.push({ text: hit[0], match: true })
    cursor = start + hit[0].length
  }
  if (cursor < text.length || !result.length) result.push({ text: text.slice(cursor), match: false })
  return result
}

function keywordPattern(keyword: string) {
  return new RegExp(keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu')
}

/** 将搜索摘要移到命中附近，避免关键词被长正文的折叠遮住。 */
export function searchExcerpt(text: string, keyword = ''): string {
  const needle = keyword.trim().slice(0, 100)
  if (!needle || text.length <= 240) return text
  const hit = keywordPattern(needle).exec(text)
  if (!hit) return text
  const start = Math.max(0, hit.index - 24), end = Math.min(text.length, Math.max(start + 240, hit.index + hit[0].length))
  return (start ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '')
}
