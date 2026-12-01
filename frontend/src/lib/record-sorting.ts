export const recordSortOptions = [
  { value: 'newest', label: '最新发布', description: '按发布时间从新到旧' },
  { value: 'occurred', label: '事情发生时间', description: '发生日期从近到远，日期待补排在最后' },
  { value: 'recentInteraction', label: '最近互动', description: '最近有评论、补充或点赞的记录在前' },
  { value: 'photosFirst', label: '有照片优先', description: '包含共同补充的照片，纯文字记录仍会显示' },
  { value: 'participated', label: '我参与过的共同回忆', description: '只看自己发起或补充过的共同回忆' },
] as const

export type RecordSort = (typeof recordSortOptions)[number]['value']

export function restoredRecordSort(value: unknown): RecordSort {
  return recordSortOptions.find((option) => option.value === value)?.value ?? 'newest'
}
