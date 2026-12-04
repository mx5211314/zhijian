import { nextTick, onBeforeUnmount, onMounted, watch } from 'vue'
import { afterListPaint } from '../lib/list-loading'
import { LOCAL_LOGOUT_EVENT } from '../lib/local-drafts'
import { backgroundScrollTop, browsingMemoryOwner, captureReadingPosition, clearBrowsingMemory, positionTop, readBrowsingEntry, writeBrowsingEntry, type BrowsingEntry } from '../lib/browsing-memory'

interface Options {
  resetStateOnFirstVisit?: boolean
  key: () => string
  state: () => Record<string, unknown>
  apply: (state: Record<string, unknown>) => void
  count: () => number
  hasMore: () => boolean
  loading: () => boolean
  error: () => string
  loadMore: () => Promise<void>
  selector?: string
}

/** 只记住阅读线索；返回时仍由页面自己的接口重新读取并鉴权。 */
export function useBrowsingMemory(options: Options) {
  if (typeof window === 'undefined') {
    watch(options.key, (_next, previous) => { if (previous !== undefined) options.apply({}) }, { flush: 'sync' })
    return
  }
  const selector = options.selector ?? '[data-post-id]'
  const owner = browsingMemoryOwner()
  const sameOwner = () => !!owner && owner === browsingMemoryOwner()
  let key = '', pending: BrowsingEntry | undefined, disposed = false, mounted = false
  let restoring = false, version = 0, applying = false, disabled = false
  let position = { top: 0 } as BrowsingEntry['position']
  let state: Record<string, unknown> = {}, count = 0
  let frame: number | undefined
  let backgroundObserver: MutationObserver | undefined
  function snapshot() {
    if (disposed || disabled || applying || pending || restoring || !key || !sameOwner()) return
    state = JSON.parse(JSON.stringify(options.state())) as Record<string, unknown>
    count = options.count()
    const top = backgroundScrollTop()
    position = document.body.style.position === 'fixed' ? { ...position, top } : captureReadingPosition(document, selector, top)
    save()
  }
  function save() {
    if (!key || disabled || !sameOwner()) return
    if (pending) writeBrowsingEntry(key, pending)
    else writeBrowsingEntry(key, { state, count, position })
  }
  function cancel() {
    version++
    pending = undefined
  }
  async function restore() {
    if (!mounted || disposed || disabled || restoring || !pending || options.loading() || options.error() || !sameOwner() || document.body.style.position === 'fixed') return
    const entry = pending, request = version
    restoring = true
    try {
      let pages = 0
      while (options.count() < entry.count && options.hasMore() && pages++ < 60) {
        const previousCount = options.count()
        await options.loadMore()
        if (disposed || request !== version || pending !== entry || options.error() || !sameOwner()) return
        if (options.count() <= previousCount) break
      }
      await nextTick()
      await afterListPaint()
      if (disposed || request !== version || pending !== entry || options.loading() || options.error() || !sameOwner() || document.body.style.position === 'fixed') return
      // 图片预留尺寸后再定位；用内容锚点抵消新增/删除记录导致的高度变化。
      window.scrollTo({ top: positionTop(document, selector, entry.position, backgroundScrollTop()), behavior: 'instant' })
      pending = undefined
    } finally {
      restoring = false
      if (!disposed && !pending) snapshot()
      else if (request !== version) void restore()
    }
  }
  watch(options.key, (next, previous) => {
    save()
    cancel()
    key = next
    pending = readBrowsingEntry(key)
    applying = true
    if (pending || previous !== undefined || options.resetStateOnFirstVisit) options.apply(pending?.state ?? {})
    applying = false
    state = JSON.parse(JSON.stringify(options.state())) as Record<string, unknown>
    count = 0
    position = pending?.position ?? { top: 0 }
  }, { immediate: true, flush: 'sync' })
  watch(() => JSON.stringify(options.state()), () => {
    if (applying) return
    cancel()
    snapshot()
  }, { flush: 'sync' })
  watch([options.loading, options.count, options.error], () => {
    if (pending) void restore()
    else snapshot()
  }, { flush: 'post' })
  function userScroll() {
    if (document.body.style.position === 'fixed') return
    if (pending) cancel()
    snapshot()
  }
  function scroll() {
    if (frame !== undefined) return
    frame = window.requestAnimationFrame(() => { frame = undefined; snapshot() })
  }
  function keyScroll(event: KeyboardEvent) {
    if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key) &&
      !(event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]'))) userScroll()
  }
  function logout() { disabled = true; cancel(); clearBrowsingMemory() }
  function storage(event: StorageEvent) { if (event.key === LOCAL_LOGOUT_EVENT) logout() }
  onMounted(() => {
    mounted = true
    window.addEventListener('scroll', scroll, { passive: true })
    window.addEventListener('wheel', userScroll, { passive: true })
    window.addEventListener('touchmove', userScroll, { passive: true })
    window.addEventListener('keydown', keyScroll)
    window.addEventListener('pagehide', snapshot)
    window.addEventListener(LOCAL_LOGOUT_EVENT, logout)
    window.addEventListener('storage', storage)
    if (typeof MutationObserver !== 'undefined') {
      backgroundObserver = new MutationObserver(() => { if (pending) void restore() })
      backgroundObserver.observe(document.body, { attributes: true, attributeFilter: ['style'] })
    }
    void restore()
  })
  onBeforeUnmount(() => {
    save()
    disposed = true
    cancel()
    if (frame !== undefined) window.cancelAnimationFrame(frame)
    backgroundObserver?.disconnect()
    window.removeEventListener('scroll', scroll)
    window.removeEventListener('wheel', userScroll)
    window.removeEventListener('touchmove', userScroll)
    window.removeEventListener('keydown', keyScroll)
    window.removeEventListener('pagehide', snapshot)
    window.removeEventListener(LOCAL_LOGOUT_EVENT, logout)
    window.removeEventListener('storage', storage)
  })
}
