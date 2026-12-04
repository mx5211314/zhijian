import { onBeforeUnmount, onMounted, shallowRef, type ComponentPublicInstance } from 'vue'

/**
 * 为原生 <details> 下拉菜单补齐点外关闭、Escape 关闭与选中操作后自动收起。
 */
export function useDetailsMenu() {
  const menu = shallowRef<HTMLDetailsElement>()

  function bind(element: Element | ComponentPublicInstance | null) {
    menu.value = element instanceof HTMLDetailsElement ? element : undefined
  }

  function close(restoreFocus = false) {
    const element = menu.value
    if (!element?.open) return
    element.open = false
    if (restoreFocus) element.querySelector<HTMLElement>('summary')?.focus({ preventScroll: true })
  }

  function onOutsideClick(event: MouseEvent) {
    if (event.target instanceof Node && !menu.value?.contains(event.target)) close(false)
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || !menu.value?.open) return
    event.preventDefault()
    event.stopPropagation()
    close(true)
  }

  function onClick(event: MouseEvent) {
    const element = menu.value
    if (!element?.open || !(event.target instanceof Element)) return
    const action = event.target.closest('button:not(:disabled), a[href]')
    if (!action || action.closest('summary')) return
    // 只有焦点仍留在即将折叠的菜单内部时才归还到触发按钮，避免抢走新弹窗或输入框焦点。
    const active = document.activeElement
    const shouldRestoreFocus = !active || active === document.body || element.contains(active)
    close(shouldRestoreFocus)
  }

  onMounted(() => document.addEventListener('click', onOutsideClick, true))
  onBeforeUnmount(() => document.removeEventListener('click', onOutsideClick, true))

  return { menu, bind, close, onKeydown, onClick }
}
