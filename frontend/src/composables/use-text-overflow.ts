import { nextTick, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'

/** 根据实际三行排版决定是否提供全文入口，不以字符数猜测换行。 */
export function useTextOverflow(element: Ref<HTMLElement | undefined>, content: () => unknown) {
  const overflowing = ref(true)
  let observer: ResizeObserver | undefined
  let disposed = false
  let frame: number | undefined
  function measure() {
    const node = element.value
    if (!node || !node.isConnected || node.clientHeight === 0) {
      overflowing.value = true
      return
    }
    overflowing.value = node.scrollHeight > node.clientHeight + 1
  }
  function schedule() {
    if (disposed) return
    if (frame !== undefined) cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => {
      frame = undefined
      measure()
    })
  }
  watch(
    content,
    async () => {
      await nextTick()
      schedule()
    },
    { flush: 'post' },
  )
  watch(element, (node, previous) => {
    if (previous) observer?.unobserve(previous)
    if (node) observer?.observe(node)
    schedule()
  }, { flush: 'post' })
  onMounted(() => {
    if (element.value) schedule()
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(schedule)
      observer.observe(document.documentElement)
      if (element.value) observer.observe(element.value)
    }
    window.addEventListener('resize', schedule)
    document.fonts?.addEventListener('loadingdone', schedule)
    void document.fonts?.ready.then(() => { if (!disposed) schedule() })
    schedule()
  })
  onBeforeUnmount(() => {
    disposed = true
    observer?.disconnect()
    if (frame !== undefined) cancelAnimationFrame(frame)
    window.removeEventListener('resize', schedule)
    document.fonts?.removeEventListener('loadingdone', schedule)
  })
  return overflowing
}
