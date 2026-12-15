import type { Circle, CircleTheme } from '../types'
import { coverUrl } from './format'

export const circleThemes: {
  key: CircleTheme
  label: string
  color: string
  background: string
  line: string
}[] = [
  { key: 'forest', label: '森林来信', color: '#355941', background: '#edf2e8', line: '#b8cbb3' },
  { key: 'sea', label: '海盐日记', color: '#2f5969', background: '#eaf2f4', line: '#a9c5ce' },
  { key: 'sunset', label: '落日放映', color: '#825037', background: '#f8eee4', line: '#ddbea5' },
  { key: 'dusk', label: '暮色漫谈', color: '#635173', background: '#f0edf5', line: '#c8bad5' },
]
export const circleCoverUrl = (circle: Pick<Circle, 'coverKey' | 'coverMediaId'>) =>
  circle.coverMediaId && /^[0-9a-f-]{36}$/.test(circle.coverMediaId)
    ? '/api/media/' + circle.coverMediaId
    : coverUrl(circle.coverKey)
export function circleThemeStyle(theme?: string) {
  const selected = circleThemes.find((item) => item.key === theme) ?? circleThemes[0]!
  return {
    '--circle-color': selected.color,
    '--circle-background': selected.background,
    '--circle-line': selected.line,
  }
}

/** 导航与首页目录保持一致，置顶之间保留服务端排好的顺序。 */
export function preferredCircles(circles: Circle[], favorites: Set<number>) {
  return circles.filter((circle) => circle.status !== 'ARCHIVED').sort(
    (a, b) => Number(!!b.pinned) - Number(!!a.pinned) ||
      (a.pinned ? 0 : Number(favorites.has(b.id)) - Number(favorites.has(a.id))),
  )
}
