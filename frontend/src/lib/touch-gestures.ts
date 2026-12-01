type GestureOptions = {
  axis: 'x' | 'y'
  threshold: number
  positiveOnly?: boolean
  canStart: (event: TouchEvent) => boolean
  canMove?: () => boolean
  onProgress?: (distance: number) => void
  onSwipe: (direction: 1 | -1) => void
}

// 一次触摸只锁定一个方向；双指、取消和反向滚动均不接管浏览器手势。
export function createTouchGesture(options: GestureOptions) {
  let start: { id: number; x: number; y: number } | undefined
  let distance = 0
  let locked = false
  const zoomed = () => (window.visualViewport?.scale ?? 1) > 1.01
  function reset() {
    start = undefined
    distance = 0
    locked = false
    options.onProgress?.(0)
  }
  function touchstart(event: TouchEvent) {
    reset()
    const touch = event.touches[0]
    if (event.touches.length !== 1 || !touch || zoomed() || !options.canStart(event)) return
    start = { id: touch.identifier, x: touch.clientX, y: touch.clientY }
  }
  function touchmove(event: TouchEvent) {
    if (!start) return
    const touch = event.touches[0]
    if (
      event.touches.length !== 1 ||
      !touch ||
      touch.identifier !== start.id ||
      zoomed() ||
      options.canMove?.() === false
    ) {
      reset()
      return
    }
    const x = touch.clientX - start.x,
      y = touch.clientY - start.y
    const primary = options.axis === 'x' ? x : y
    const cross = options.axis === 'x' ? y : x
    if (!locked) {
      if (Math.max(Math.abs(primary), Math.abs(cross)) < 10) return
      if (Math.abs(primary) < Math.abs(cross) * 1.25 || (options.positiveOnly && primary <= 0)) {
        reset()
        return
      }
      locked = true
    }
    distance = options.positiveOnly ? Math.max(0, primary) : primary
    if (event.cancelable) event.preventDefault()
    options.onProgress?.(distance)
  }
  function touchend(event: TouchEvent) {
    const finished = event.changedTouches[0]
    const direction = distance >= 0 ? 1 : -1
    const complete =
      start &&
      finished?.identifier === start.id &&
      event.touches.length === 0 &&
      locked &&
      Math.abs(distance) >= options.threshold &&
      !zoomed() &&
      options.canMove?.() !== false
    reset()
    if (complete) options.onSwipe(direction)
  }
  return { touchstart, touchmove, touchend, touchcancel: reset, reset }
}

export function touchElement(event: TouchEvent): Element | null {
  return event.target instanceof Element ? event.target : null
}

export function isTouchControl(element: Element | null): boolean {
  return !!element?.closest(
    'button, a, input, textarea, select, label, summary, [role=button], [contenteditable]:not([contenteditable=false]), [data-no-swipe]',
  )
}

export function scrollChainAtTop(element: Element, boundary?: Element): boolean {
  for (let current: Element | null = element; current; current = current.parentElement) {
    // 横向滚动区域优先保留自己的手势，避免手指斜滑时刷新整页。
    if (current.scrollTop > 1 || current.scrollWidth > current.clientWidth + 1) return false
    if (current === boundary) return true
  }
  return !boundary && (document.scrollingElement?.scrollTop ?? window.scrollY) <= 1
}
