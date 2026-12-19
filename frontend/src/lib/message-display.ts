// 以用户本地日历日分组，不改变服务端消息排序和游标。
export function messageDayKey(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? value
    : [date.getFullYear(), date.getMonth() + 1, date.getDate()].join('-')
}

export function messageDayLabel(value: string, now = new Date()): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  if (messageDayKey(value) === messageDayKey(now.toISOString())) return '今天'
  const yesterday = new Date(now)
  yesterday.setDate(yesterday.getDate() - 1)
  if (messageDayKey(value) === messageDayKey(yesterday.toISOString())) return '昨天'
  return new Intl.DateTimeFormat('zh-CN', {
    ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' as const } : {}),
    month: 'long',
    day: 'numeric',
  }).format(date)
}

export function messageTime(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? ''
    : new Intl.DateTimeFormat('zh-CN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(date)
}
