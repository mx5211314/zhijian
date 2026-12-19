<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch, useId } from 'vue'
import { X } from '@lucide/vue'
import { createTouchGesture, isTouchControl, scrollChainAtTop, touchElement } from '../lib/touch-gestures'
import FeedbackErrors from './FeedbackErrors.vue'
import { useFeedbackStore } from '../stores/feedback'
const feedback = useFeedbackStore()
const feedbackSurface = 'dialog:' + useId()
defineExpose({ feedbackSurface })
const props = withDefaults(
  defineProps<{ open: boolean; title: string; wide?: boolean; busy?: boolean; mobileFullScreen?: boolean }>(),
  { wide: false, busy: false, mobileFullScreen: false },
)
const emit = defineEmits<{ close: [] }>()
const dialog = ref<HTMLDialogElement>()
const visibleHeight = ref(window.visualViewport?.height ?? window.innerHeight)
function updateVisibleHeight() {
  visibleHeight.value = window.visualViewport?.height ?? window.innerHeight
}
window.visualViewport?.addEventListener('resize', updateVisibleHeight)
window.addEventListener('resize', updateVisibleHeight)
let opener: HTMLElement | undefined
let transition = 0
let pressedInside = false
function onDialogPointerDown(event: PointerEvent) {
  pressedInside = event.target !== dialog.value
}
function onDialogClick(event: MouseEvent) {
  const inside = pressedInside
  pressedInside = false
  if (!inside && event.target === dialog.value) close()
}
function restoreFocus() {
  const target = opener
  opener = undefined
  if (target?.isConnected) target.focus({ preventScroll: true })
}
watch(
  () => props.open,
  async (open) => {
    const current = ++transition
    pressedInside = false
    if (open && !dialog.value?.open) {
      opener = document.activeElement instanceof HTMLElement ? document.activeElement : undefined
    }
    if (!open) feedback.clearSurface(feedbackSurface)
    await nextTick()
    if (current !== transition) return
    if (open && !dialog.value?.open) {
      dialog.value?.showModal()
      const initial = dialog.value?.querySelector<HTMLElement>('[autofocus]') ??
        dialog.value?.querySelector<HTMLElement>('button:not(:disabled)')
      initial?.focus({ preventScroll: true })
    }
    if (!open && dialog.value?.open) {
      dialog.value.close()
      restoreFocus()
    }
  },
  { immediate: true, flush: 'sync' },
)
function close() {
  if (!props.busy) emit('close')
}
watch(
  () => props.busy,
  async (busy) => {
    if (!busy) return
    await nextTick()
    const modal = dialog.value
    const active = document.activeElement
    if (!modal?.open || modal.querySelector('dialog[open]')) return
    // 控件禁用后浏览器可能丢失焦点，把键盘入口移到可滚动内容区。
    if (active === document.body || active === modal ||
      (active instanceof HTMLElement && active.closest('dialog') === modal && active.matches(':disabled'))) {
      modal.querySelector<HTMLElement>('.modal-inner')?.focus({ preventScroll: true })
    }
  },
)
let dismissOrigin: Element | null = null
const dismissGesture = createTouchGesture({
  axis: 'y', threshold: 96, positiveOnly: true,
  canStart: (event) => {
    const element = touchElement(event), modal = dialog.value
    dismissOrigin = element
    return props.open && !props.busy && !!element && !!modal && element !== modal &&
      !isTouchControl(element) && !element.closest('.photo-viewer-stage') &&
      scrollChainAtTop(element, modal)
  },
  canMove: () => props.open && !props.busy && !!dismissOrigin && !!dialog.value &&
    scrollChainAtTop(dismissOrigin, dialog.value),
  onSwipe: close,
})
watch(() => [props.open, props.busy], () => dismissGesture.reset())
function keepFocus(event: KeyboardEvent) {
  if (event.key !== 'Tab' || !dialog.value) return
  // 嵌套弹窗的 Tab 事件会冒泡，只有实际拥有焦点的弹窗处理。
  if (event.target instanceof Element && event.target.closest('dialog') !== dialog.value) return
  // 部分浏览器反向切换焦点时会先进入浏览器工具栏；在弹窗内明确环回。
  const controls = [
    ...dialog.value.querySelectorAll<HTMLElement>(
      'button, a[href], input, select, textarea, summary, [tabindex]',
    ),
  ].filter(
    (element) =>
      element.tabIndex >= 0 &&
      !element.matches(':disabled') && !element.closest('[hidden], [inert]') &&
      element.getClientRects().length > 0 &&
      getComputedStyle(element).visibility !== 'hidden',
  )
  if (!controls.length) {
    event.preventDefault()
    dialog.value.focus()
    return
  }
  const first = controls[0]!
  const last = controls[controls.length - 1]!
  const active = document.activeElement
  if (!controls.some((element) => element === active)) {
    event.preventDefault()
    ;(event.shiftKey ? last : first).focus({ preventScroll: true })
    return
  }
  if (event.shiftKey && (active === first || active === dialog.value)) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && (active === last || active === dialog.value)) {
    event.preventDefault()
    first.focus()
  }
}
onBeforeUnmount(() => {
  transition++
  dismissGesture.reset()
  feedback.clearSurface(feedbackSurface)
  if (dialog.value?.open) {
    dialog.value.close()
    restoreFocus()
  }
  window.visualViewport?.removeEventListener('resize', updateVisibleHeight)
  window.removeEventListener('resize', updateVisibleHeight)
})
</script>
<template>
  <dialog
    ref="dialog"
    class="modal"
    tabindex="-1"
    :data-feedback-surface="feedbackSurface"
    :class="{ 'modal-wide': wide, 'modal-mobile-fullscreen': mobileFullScreen }"
    :style="{ '--visible-height': visibleHeight + 'px' }"
    :aria-busy="busy"
    :aria-label="title"
    @cancel.prevent="close"
    @keydown="keepFocus"
    @touchstart.passive="dismissGesture.touchstart"
    @touchmove="dismissGesture.touchmove"
    @touchend="dismissGesture.touchend"
    @touchcancel="dismissGesture.touchcancel"
    @pointerdown="onDialogPointerDown"
    @click="onDialogClick"
  >
    <div class="modal-inner" v-if="open" :tabindex="busy ? 0 : undefined">
      <header class="modal-header">
        <h2>{{ title }}</h2>
        <button class="icon-button" type="button" aria-label="关闭" :disabled="busy" @click="close">
          <X :size="20" />
        </button>
      </header>
      <FeedbackErrors :surface="feedbackSurface" />
      <slot />
    </div>
  </dialog>
</template>

<style>
@media (max-width: 760px) {
  dialog.modal.modal-mobile-fullscreen {
    top: 0;
    bottom: auto;
    left: 0;
    right: auto;
    margin: 0;
    width: 100%;
    max-width: 100%;
    height: var(--visible-height, 100dvh);
    max-height: var(--visible-height, 100dvh);
    border: 0;
    border-radius: 0;
  }
  dialog.modal-mobile-fullscreen > .modal-inner {
    padding: max(12px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(16px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left));
  }
  dialog.modal-mobile-fullscreen .modal-header {
    position: sticky;
    top: 0;
    z-index: 3;
    background: var(--visual-paper, var(--theme-surface));
  }
  dialog.modal-mobile-fullscreen .modal-header .icon-button { min-width: 44px; min-height: 44px; }
  dialog.composer-modal.modal-mobile-fullscreen {
    top: var(--composer-viewport-top, 0px);
    height: var(--composer-viewport-height, var(--visible-height, 100dvh));
    max-height: var(--composer-viewport-height, var(--visible-height, 100dvh));
  }
  dialog:is(.composer-modal, .post-detail-modal).modal-mobile-fullscreen > .modal-inner {
    height: 100%;
    min-height: 0;
    padding: 0;
  }
  dialog:is(.composer-modal, .post-detail-modal).modal-mobile-fullscreen .modal-header {
    padding-top: max(10px, env(safe-area-inset-top));
    padding-inline: max(16px, env(safe-area-inset-left)) max(16px, env(safe-area-inset-right));
  }
}
</style>
