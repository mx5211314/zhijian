const segmenter =
  typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter('zh-CN', { granularity: 'grapheme' })
    : undefined

export function avatarText(displayName: string): { text: string; scale: number } {
  const characters = segmenter
    ? Array.from(segmenter.segment(displayName.trim()), (part) => part.segment)
    : Array.from(displayName.trim())
  return { text: characters.slice(0, 2).join('') || '你', scale: 0.36 }
}
