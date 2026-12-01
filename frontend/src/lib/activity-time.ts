import type { ActivityPhase, ActivityResponse } from '../types'
import { randomUuid } from './crypto'

export const activityResponses: { value: ActivityResponse; label: string }[] = [
  { value: 'GOING', label: '参加' },
  { value: 'TENTATIVE', label: '待定' },
  { value: 'DECLINED', label: '不参加' },
]
export const activityPhases: Record<ActivityPhase, string> = {
  UPCOMING: '还没开始',
  ONGOING: '正在进行',
  FINISHED: '已结束',
  CANCELLED: '已取消',
}
/** 为活动请求生成幂等键，兼容没有 randomUUID 的 HTTP 环境。 */
export function activityRequestKey(): string {
  return randomUuid()
}
export function responseLabel(response?: ActivityResponse | null): string {
  return activityResponses.find((item) => item.value === response)?.label ?? '还没回复'
}
/** datetime-local 只作为北京时间的墙上时间，不能隐式套用浏览器时区。 */
export function activityInstant(value: string): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return
  const parsed = new Date(value + ':00Z')
  const year = Number(value.slice(0, 4))
  if (
    year < 2000 ||
    year > 2100 ||
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 16) !== value
  )
    return
  return value + ':00+08:00'
}
export function beijingInput(value: string | number): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Date(date.getTime() + 8 * 3600_000).toISOString().slice(0, 16)
}
export function activityDateParts(value: string) {
  const date = new Date(value)
  const local = beijingInput(value)
  return {
    month: Number(local.slice(5, 7)) + '月',
    day: local.slice(8, 10),
    week: new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', weekday: 'short' }).format(
      date,
    ),
  }
}
export function activityTimeRange(start: string, end: string): string {
  const first = beijingInput(start),
    last = beijingInput(end)
  const date = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'short',
  }).format(new Date(start))
  if (first.slice(0, 10) === last.slice(0, 10))
    return date + ' · ' + first.slice(11) + '–' + last.slice(11)
  return date + ' ' + first.slice(11) + ' — ' + last.slice(0, 10) + ' ' + last.slice(11)
}
export function validateActivityTime(start: string, end: string): string {
  const first = activityInstant(start),
    last = activityInstant(end)
  if (!first || !last) return '请选择 2000 到 2100 年之间的有效日期和时间。'
  const duration = new Date(last).getTime() - new Date(first).getTime()
  if (duration <= 0) return '结束时间应晚于开始时间。'
  if (duration > 7 * 86400_000) return '一次活动最多安排 7 天。'
  return ''
}
