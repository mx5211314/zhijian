import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

/** 只滚动编辑区；可视视口包含软键盘和浏览器平移后的实际边界。 */
export function useComposerViewport(isOpen: () => boolean) {
  const scrollArea = ref<HTMLElement>()
  const height = ref(window.visualViewport?.height ?? window.innerHeight ?? 800)
  const top = ref(window.visualViewport?.offsetTop ?? 0)
  let focusTimer: ReturnType<typeof setTimeout> | undefined
  function revealInput() {
    if (!isOpen() || typeof document === 'undefined') return
    const area = scrollArea.value
    const active = document.activeElement
    if (!area || !(active instanceof HTMLElement) || !area.contains(active)) return
    // 只有文字输入需要等待软键盘；按钮的延迟滚动会移动正在点按的落点。
    if (
      !active.matches(
        'input:not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([type="color"]):not([type="range"]), textarea, [contenteditable]:not([contenteditable="false"])',
      )
    )
      return
    const bounds = area.getBoundingClientRect()
    const input = active.getBoundingClientRect()
    const start = bounds.top + 12
    const end = bounds.bottom - 12
    if (input.top < start) area.scrollTop += input.top - start
    else if (input.bottom > end)
      area.scrollTop += Math.min(input.bottom - end, Math.max(0, input.top - start))
  }
  function keepInputVisible() {
    clearTimeout(focusTimer)
    focusTimer = setTimeout(revealInput, 80)
  }
  function cancelReveal() {
    clearTimeout(focusTimer)
  }
  function updateViewport() {
    height.value = window.visualViewport?.height ?? window.innerHeight ?? 800
    top.value = window.visualViewport?.offsetTop ?? 0
    keepInputVisible()
  }
  watch(isOpen, updateViewport)
  onMounted(() => {
    window.visualViewport?.addEventListener('resize', updateViewport)
    window.visualViewport?.addEventListener('scroll', updateViewport)
    window.addEventListener('resize', updateViewport)
  })
  onBeforeUnmount(() => {
    clearTimeout(focusTimer)
    window.visualViewport?.removeEventListener('resize', updateViewport)
    window.visualViewport?.removeEventListener('scroll', updateViewport)
    window.removeEventListener('resize', updateViewport)
  })
  return {
    scrollArea,
    keepInputVisible,
    cancelReveal,
    viewportStyle: computed(() => ({
      '--composer-viewport-height': height.value + 'px',
      '--composer-viewport-top': top.value + 'px',
    })),
  }
}
