import type { Post } from '../types'

export type MemoryGroup = { key: string; title: string; items: Post[] }
export type MemoryYear = { year: string; months: MemoryGroup[]; count: number }
export function memoryYears(items: Post[]): MemoryYear[] {
  const years = new Map<string, MemoryYear>()
  for (const month of memoryGroups(items)) {
    const year = month.key === 'undated' ? 'undated' : month.key.slice(0, 4)
    if (!years.has(year)) years.set(year, { year, months: [], count: 0 })
    const section = years.get(year)!
    section.months.push(month)
    section.count += month.items.length
  }
  return [...years.values()]
}
export function memoryGroups(items: Post[]): MemoryGroup[] {
  const groups = new Map<string, MemoryGroup>()
  for (const post of items) {
    const key = post.occurredOn?.slice(0, 7) || 'undated'
    if (!groups.has(key))
      groups.set(key, {
        key,
        title:
          key === 'undated'
            ? '还没记下确切日期'
            : Number(key.slice(0, 4)) + ' 年 ' + Number(key.slice(5)) + ' 月',
        items: [],
      })
    groups.get(key)!.items.push(post)
  }
  return [...groups.values()]
}

export function occurrenceLabel(post: Pick<Post, 'occurredOn' | 'timeLabel'>): string {
  if (!post.occurredOn) return post.timeLabel || '日期待补'
  return Number(post.occurredOn.slice(5, 7)) + ' 月 ' + Number(post.occurredOn.slice(8, 10)) + ' 日'
}
