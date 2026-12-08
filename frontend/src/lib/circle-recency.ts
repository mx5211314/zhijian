import type { Circle } from '../types'

/** 圈子接口只返回当前成员有权查看的最新内容时间；无后缀的服务端时间按 UTC 解释。 */
export function circleRecency(
  circle: Pick<Circle, 'lastContentAt' | 'postCount'>,
  now = Date.now(),
) {
  const input = circle.lastContentAt
  const timestamp = input
    ? Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(input) ? input : input + 'Z')
    : NaN
  if (!Number.isFinite(timestamp))
    return { label: circle.postCount ? '进入圈子回看' : '还没有记录', datetime: undefined }
  const beijingDay = (value: number) => Math.floor((value + 8 * 3600000) / 86400000)
  const days = Math.max(0, beijingDay(now) - beijingDay(timestamp))
  const date = new Date(timestamp)
  const sameYear =
    new Date(now + 8 * 3600000).getUTCFullYear() ===
    new Date(timestamp + 8 * 3600000).getUTCFullYear()
  const label =
    days === 0
      ? '今天有更新'
      : days === 1
        ? '昨天有更新'
        : date.toLocaleDateString('zh-CN', {
            timeZone: 'Asia/Shanghai',
            year: sameYear ? undefined : 'numeric',
            month: 'long',
            day: 'numeric',
          }) + '更新'
  return { label, datetime: date.toISOString() }
}
