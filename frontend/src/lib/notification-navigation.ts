import type { RouteLocationNormalizedLoaded, Router } from 'vue-router'

/** 通知地址沿用当前页面，保留分类、筛选和已加载列表。 */
export function notificationLocation(route: RouteLocationNormalizedLoaded, id: number) {
  return {
    path: route.path,
    query: { ...route.query, notification: String(id) },
    hash: route.hash,
    state: { notificationReturn: route.fullPath },
  }
}

export function notificationId(value: unknown) {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) return undefined
  const id = Number(value)
  return Number.isSafeInteger(id) ? id : undefined
}

/** 只忽略通知参数；导航到其他页面或更改筛选时不能套用旧滚动位置。 */
export function notificationBackground(url: string) {
  const location = new URL(url, 'http://between.local')
  location.searchParams.delete('notification')
  return location.pathname + location.search + location.hash
}

export function closeNotificationLocation(router: Router, route: RouteLocationNormalizedLoaded) {
  const query = { ...route.query }
  delete query.notification
  const destination = { path: route.path, query, hash: route.hash }
  const previous = window.history.state?.notificationReturn
  if (typeof previous === 'string' && previous === router.resolve(destination).fullPath) router.back()
  else void router.replace(destination)
}

/** 等待页面前台的一次实际绘制；只在目标进入详情可见区域后确认已读。 */
export function waitForNotificationTarget(container: HTMLElement, element: HTMLElement, signal: AbortSignal) {
  return new Promise<boolean>(resolve => {
    let frame = 0
    let observer: IntersectionObserver | undefined
    let settled = false
    const finish = (visible: boolean) => {
      if (settled) return
      settled = true
      cancelAnimationFrame(frame)
      observer?.disconnect()
      document.removeEventListener('visibilitychange', schedule)
      container.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      signal.removeEventListener('abort', abort)
      resolve(visible)
    }
    const abort = () => finish(false)
    const check = () => {
      if (signal.aborted || !element.isConnected || !container.isConnected) { finish(false); return }
      if (document.visibilityState !== 'visible') return
      const dialog = element.closest('dialog')
      if (!dialog?.open || window.getComputedStyle(element).visibility !== 'visible') return
      const target = element.getBoundingClientRect(), bounds = container.getBoundingClientRect()
      if (target.width > 0 && target.height > 0 &&
        Math.min(target.bottom, bounds.bottom, window.innerHeight) > Math.max(target.top, bounds.top, 0) &&
        Math.min(target.right, bounds.right, window.innerWidth) > Math.max(target.left, bounds.left, 0)) finish(true)
    }
    function schedule() {
      if (settled) return
      cancelAnimationFrame(frame)
      // 第一帧把展开与定位交给浏览器绘制，下一帧再确认可见性。
      frame = requestAnimationFrame(() => { frame = requestAnimationFrame(check) })
    }
    if (signal.aborted) { finish(false); return }
    signal.addEventListener('abort', abort, { once: true })
    document.addEventListener('visibilitychange', schedule)
    container.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(schedule, { root: container })
      observer.observe(element)
    }
    schedule()
  })
}
