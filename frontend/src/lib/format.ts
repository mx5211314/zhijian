export function relativeDate(input: string): string {
  const date = new Date(input)
  if (Number.isNaN(date.getTime())) return ''
  const minutes = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60000))
  if (minutes < 1) return '刚刚'
  if (minutes < 60) return minutes + ' 分钟前'
  if (minutes < 1440) return Math.floor(minutes / 60) + ' 小时前'
  if (minutes < 2880) return '昨天'
  return date.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' })
}
export function fullDate(input?: string): string {
  if (!input) return ''
  const date = new Date(input)
  return Number.isNaN(date.getTime())
    ? input
    : date.toLocaleDateString('zh-CN', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        // 事情发生日期没有时区，不能因为浏览器在较西的时区就显示为前一天。
        timeZone: /^\d{4}-\d{2}-\d{2}$/.test(input) ? 'UTC' : undefined,
      })
}
export function safeExternalUrl(input: string): string | undefined {
  try {
    const url = new URL(input)
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password
      ? url.href
      : undefined
  } catch {
    return undefined
  }
}
export const coverUrl = (key: string) =>
  '/images/' +
  (['mountain', 'forest', 'coast', 'table', 'city', 'night'].includes(key) ? key : 'mountain') +
  '.jpg'
export const monthLabels = [
  '一月',
  '二月',
  '三月',
  '四月',
  '五月',
  '六月',
  '七月',
  '八月',
  '九月',
  '十月',
  '十一月',
  '十二月',
]
