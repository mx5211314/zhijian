export function calendarDate(value: string): Date | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return
  const date = new Date(value + 'T12:00:00Z')
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return
  return date
}
export function dateKey(date: Date): string {
  return date.toISOString().slice(0, 10)
}
export function calendarToday(now = new Date()): string {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}
export function shiftDate(value: string, days: number): string {
  const date = calendarDate(value)!
  date.setUTCDate(date.getUTCDate() + days)
  return dateKey(date)
}
export function monthDate(year: number, month: number, day: number): string {
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return dateKey(new Date(Date.UTC(year, month, Math.min(day, last), 12)))
}
export function calendarWeeks(month: string): string[][] {
  const first = calendarDate(month.slice(0, 7) + '-01')!
  const start = shiftDate(dateKey(first), -((first.getUTCDay() + 6) % 7))
  return Array.from({ length: 6 }, (_, week) =>
    Array.from({ length: 7 }, (_, day) => shiftDate(start, week * 7 + day)),
  )
}
