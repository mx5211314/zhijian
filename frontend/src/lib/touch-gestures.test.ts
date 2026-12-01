import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTouchGesture, scrollChainAtTop } from './touch-gestures'

function event(x: number, y: number, options: { count?: number; id?: number; end?: boolean } = {}) {
  const point = { identifier: options.id ?? 1, clientX: x, clientY: y }
  return {
    touches: options.end ? [] : Array.from({ length: options.count ?? 1 }, () => point),
    changedTouches: [point],
    cancelable: true,
    preventDefault: vi.fn(),
  } as unknown as TouchEvent
}
beforeEach(() => vi.stubGlobal('window', { visualViewport: { scale: 1 }, scrollY: 0 }))
afterEach(() => vi.unstubAllGlobals())

describe('触摸方向与误触保护', () => {
  function setup(axis: 'x' | 'y' = 'x', positiveOnly = false) {
    const onSwipe = vi.fn(),
      onProgress = vi.fn(),
      canStart = vi.fn(() => true),
      canMove = vi.fn(() => true)
    return {
      onSwipe,
      onProgress,
      canStart,
      canMove,
      gesture: createTouchGesture({
        axis,
        threshold: 56,
        positiveOnly,
        onSwipe,
        onProgress,
        canStart,
        canMove,
      }),
    }
  }
  it.each([-1, 1] as const)('横滑只在松手后切换方向 %s', (direction) => {
    const { gesture, onSwipe } = setup()
    gesture.touchstart(event(150, 20))
    const move = event(150 + direction * 80, 26)
    gesture.touchmove(move)
    expect(move.preventDefault).toHaveBeenCalledOnce()
    expect(onSwipe).not.toHaveBeenCalled()
    gesture.touchend(event(150 + direction * 80, 26, { end: true }))
    expect(onSwipe).toHaveBeenCalledExactlyOnceWith(direction)
    gesture.touchend(event(150 + direction * 80, 26, { end: true }))
    expect(onSwipe).toHaveBeenCalledOnce()
  })
  it('短滑不切换', () => {
    const { gesture, onSwipe } = setup()
    gesture.touchstart(event(0, 0))
    gesture.touchmove(event(30, 0))
    gesture.touchend(event(30, 0, { end: true }))
    expect(onSwipe).not.toHaveBeenCalled()
  })
  it('纵向先锁定后不能转成照片横滑', () => {
    const { gesture, onSwipe } = setup()
    gesture.touchstart(event(0, 0))
    const vertical = event(5, 30)
    gesture.touchmove(vertical)
    gesture.touchmove(event(150, 32))
    gesture.touchend(event(150, 32, { end: true }))
    expect(vertical.preventDefault).not.toHaveBeenCalled()
    expect(onSwipe).not.toHaveBeenCalled()
  })
  it('下拉不接管向上滚动，也不允许同次触摸回到顶部后触发', () => {
    const { gesture, onSwipe } = setup('y', true)
    gesture.touchstart(event(0, 100))
    gesture.touchmove(event(0, 70))
    gesture.touchmove(event(0, 250))
    gesture.touchend(event(0, 250, { end: true }))
    expect(onSwipe).not.toHaveBeenCalled()
  })
  it('未在顶部开始的手势，即使随后达到顶部也不触发', () => {
    const { gesture, canStart, onSwipe } = setup('y', true)
    canStart.mockReturnValue(false)
    gesture.touchstart(event(0, 0))
    canStart.mockReturnValue(true)
    gesture.touchmove(event(0, 160))
    gesture.touchend(event(0, 160, { end: true }))
    expect(onSwipe).not.toHaveBeenCalled()
  })
  it('双指开始或中途加入第二指均不触发', () => {
    const { gesture, onSwipe } = setup()
    gesture.touchstart(event(0, 0, { count: 2 }))
    gesture.touchmove(event(100, 0))
    gesture.touchend(event(100, 0, { end: true }))
    gesture.touchstart(event(0, 0))
    gesture.touchmove(event(100, 0))
    gesture.touchstart(event(100, 0, { count: 2 }))
    gesture.touchmove(event(200, 0))
    gesture.touchend(event(200, 0, { end: true }))
    expect(onSwipe).not.toHaveBeenCalled()
  })
  it('已缩放的视口交还浏览器', () => {
    const { gesture, onSwipe } = setup()
    vi.stubGlobal('window', { visualViewport: { scale: 2 }, scrollY: 0 })
    gesture.touchstart(event(0, 0))
    const move = event(100, 0)
    gesture.touchmove(move)
    gesture.touchend(event(100, 0, { end: true }))
    expect(move.preventDefault).not.toHaveBeenCalled()
    expect(onSwipe).not.toHaveBeenCalled()
  })
  it('取消触摸清除已达阈值的手势', () => {
    const { gesture, onSwipe, onProgress } = setup()
    gesture.touchstart(event(0, 0))
    gesture.touchmove(event(100, 0))
    gesture.touchcancel()
    gesture.touchend(event(100, 0, { end: true }))
    expect(onSwipe).not.toHaveBeenCalled()
    expect(onProgress).toHaveBeenLastCalledWith(0)
  })
  it('手势途中进入提交状态或离开顶部会取消', () => {
    const { gesture, canMove, onSwipe } = setup('y', true)
    gesture.touchstart(event(0, 0))
    gesture.touchmove(event(0, 120))
    canMove.mockReturnValue(false)
    gesture.touchend(event(0, 120, { end: true }))
    expect(onSwipe).not.toHaveBeenCalled()
  })
  it('触摸标识变化不能完成旧手势', () => {
    const { gesture, onSwipe } = setup()
    gesture.touchstart(event(0, 0))
    gesture.touchmove(event(100, 0, { id: 2 }))
    gesture.touchend(event(100, 0, { id: 2, end: true }))
    expect(onSwipe).not.toHaveBeenCalled()
  })
  it('手指回撤至阈值以内不刷新', () => {
    const { gesture, onSwipe } = setup('y', true)
    gesture.touchstart(event(0, 0))
    gesture.touchmove(event(0, 120))
    gesture.touchmove(event(0, 25))
    gesture.touchend(event(0, 25, { end: true }))
    expect(onSwipe).not.toHaveBeenCalled()
  })
})

describe('滚动链顶部判断', () => {
  function element(
    parentElement: Element | null = null,
    scrollTop = 0,
    horizontal = false,
  ): Element {
    return {
      parentElement,
      scrollTop,
      scrollWidth: horizontal ? 200 : 100,
      clientWidth: 100,
    } as Element
  }
  beforeEach(() => vi.stubGlobal('document', { scrollingElement: { scrollTop: 0 } }))
  it('页面及嵌套列表全部在顶部才允许刷新', () => {
    expect(scrollChainAtTop(element(element()))).toBe(true)
    expect(scrollChainAtTop(element(element(null, 20)))).toBe(false)
    document.scrollingElement!.scrollTop = 100
    expect(scrollChainAtTop(element())).toBe(false)
  })
  it('弹窗只检查自己的滚动链，不受背景页面位置影响', () => {
    document.scrollingElement!.scrollTop = 100
    const dialog = element()
    expect(scrollChainAtTop(element(dialog), dialog)).toBe(true)
    expect(scrollChainAtTop(element(element(dialog, 50)), dialog)).toBe(false)
  })
  it('横向滚动区域不抢占下拉', () => {
    expect(scrollChainAtTop(element(element(null, 0, true)))).toBe(false)
  })
})
