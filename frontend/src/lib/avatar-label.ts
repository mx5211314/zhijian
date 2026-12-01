const segmenter =
  typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter('zh-CN', { granularity: 'grapheme' })
    : undefined

export function avatarText(displayName: string): { text: string; scale: number } {
  const characters = segmenter
    ? Array.from(segmenter.segment(displayName.trim()), (part) => part.segment)
    : Array.from(displayName.trim())
  if (!characters.length) return { text: '你', scale: 0.32 }
  const latin = /^[\p{Script=Latin}\p{N}\s._-]+$/u.test(displayName.trim())
  const shown = characters.length <= 4 ? characters : characters.slice(0, latin ? 3 : 2)
  const units = shown.reduce(
    (total, character) => total + (/^[\x20-\x7e]$/.test(character) ? 0.62 : 1),
    0,
  )
  return { text: shown.join(''), scale: Math.min(0.34, 0.8 / Math.max(units, 1)) }
}
