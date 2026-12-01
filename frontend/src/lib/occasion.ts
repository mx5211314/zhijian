export const reminderOptions = [
  { value: 0, label: '准点' },
  { value: 15, label: '提前 15 分钟' },
  { value: 30, label: '提前 30 分钟' },
  { value: 60, label: '提前 1 小时' },
  { value: 120, label: '提前 2 小时' },
  { value: 1440, label: '提前 1 天' },
  { value: 4320, label: '提前 3 天' },
  { value: 10080, label: '提前 7 天' },
  { value: 20160, label: '提前 14 天' },
  { value: 43200, label: '提前 30 天' },
] as const

export function saveCalendar(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
