import { onBeforeUnmount, watch, type Ref } from 'vue'

export function useBottomNavigation(navigation: Ref<HTMLElement | undefined>) {
  let observer: ResizeObserver | undefined
  function measure() {
    const height = navigation.value?.getBoundingClientRect().height ?? 0
    document.documentElement.style.setProperty('--mobile-nav-height', Math.ceil(height) + 'px')
  }
  const stop = watch(
    navigation,
    (element) => {
      observer?.disconnect()
      if (element && typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(measure)
        // 安全区改变的是 padding，观察 border-box 才能同步实际遮挡高度。
        observer.observe(element, { box: 'border-box' })
      }
      measure()
    },
    { flush: 'post' },
  )
  onBeforeUnmount(() => {
    stop()
    observer?.disconnect()
    document.documentElement.style.removeProperty('--mobile-nav-height')
  })
}
