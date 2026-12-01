export interface PreloadTask {
  load: () => Promise<unknown>
  allowed?: () => boolean
}

export function canPreload(): boolean {
  const connection = (navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string }
  }).connection
  return navigator.onLine !== false && document.visibilityState !== 'hidden' &&
    !connection?.saveData && !['slow-2g', '2g', '3g'].includes(connection?.effectiveType ?? '')
}

/** 首屏之后逐项执行；取消时只停止后续任务，不中断已经开始的模块下载。 */
export function scheduleIdlePreloads(tasks: PreloadTask[], completed = new Set<PreloadTask['load']>()) {
  let stopped = false
  let timer: number | undefined
  let idle: number | undefined
  const pending = tasks.filter(task => !completed.has(task.load))
  const stop = () => {
    stopped = true
    window.clearTimeout(timer)
    if (idle !== undefined) window.cancelIdleCallback?.(idle)
  }
  const schedule = () => {
    if (stopped || !pending.length) return
    timer = window.setTimeout(() => {
      if (stopped) return
      if (!canPreload()) { schedule(); return }
      if (window.requestIdleCallback) idle = window.requestIdleCallback(() => { void run() })
      else void run()
    }, 1500)
  }
  const run = async () => {
    idle = undefined
    if (stopped) return
    if (!canPreload()) { schedule(); return }
    const task = pending.shift()
    if (task && task.allowed?.() !== false && !completed.has(task.load)) {
      try { await task.load(); completed.add(task.load) }
      catch { /* 预加载失败不影响当前页面，实际打开时仍走正常错误提示。 */ }
    }
    schedule()
  }
  schedule()
  return stop
}
