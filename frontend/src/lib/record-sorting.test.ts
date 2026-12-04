import { describe, expect, it } from 'vitest'
import { recordSortOptions, restoredRecordSort } from './record-sorting'

describe('记录排序选项', () => {
  it('四个排序选项唯一，参与条件不作为排序', () => {
    expect(recordSortOptions.map((item) => item.label)).toEqual(['最新发布', '事情发生时间', '最近互动', '有照片优先'])
    expect(new Set(recordSortOptions.map((item) => item.value)).size).toBe(4)
  })
  it('阅读状态只恢复受支持的记录排序，旧状态回退最新发布', () => {
    for (const option of recordSortOptions) expect(restoredRecordSort(option.value)).toBe(option.value)
    for (const value of [undefined, null, {}, 'savedNewest', 'unknown', 'participated']) expect(restoredRecordSort(value)).toBe('newest')
  })
})
