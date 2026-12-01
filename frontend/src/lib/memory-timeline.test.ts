import { describe, expect, it } from 'vitest'
import { memoryGroups, memoryYears, occurrenceLabel } from './memory-timeline'
import type { Post } from '../types'

function memory(id: number, occurredOn?: string): Post {
  return { id, occurredOn } as Post
}
describe('回忆按发生日期分组', () => {
  it('保持服务端事件顺序，同月归组，未写日期不猜创建时间', () => {
    const groups = memoryGroups([
      memory(2, '2023-08-10'),
      memory(5, '2023-08-01'),
      memory(9, '2019-01-02'),
      memory(11),
    ])
    expect(groups.map((group) => group.title)).toEqual([
      '2023 年 8 月',
      '2019 年 1 月',
      '还没记下确切日期',
    ])
    expect(groups[0]!.items.map((post) => post.id)).toEqual([2, 5])
  })
  it('日期待补保留用户的模糊时间说明', () => {
    expect(occurrenceLabel({ occurredOn: '2020-03-04', timeLabel: '' })).toBe('3 月 4 日')
    expect(occurrenceLabel({ timeLabel: '毕业那年夏天' })).toBe('毕业那年夏天')
    expect(occurrenceLabel({ timeLabel: '' })).toBe('日期待补')
  })
  it('跨页同月合并为一个月份，再按年串成章节', () => {
    const chapters = memoryYears([
      memory(4, '2024-08-10'),
      memory(3, '2024-08-01'),
      memory(2, '2024-03-01'),
      memory(1, '2019-05-01'),
      memory(9),
    ])
    expect(
      chapters.map(({ year, count, months }) => [year, count, months.map((month) => month.key)]),
    ).toEqual([
      ['2024', 3, ['2024-08', '2024-03']],
      ['2019', 1, ['2019-05']],
      ['undated', 1, ['undated']],
    ])
    expect(chapters[0]!.months[0]!.items.map((item) => item.id)).toEqual([4, 3])
  })
})
