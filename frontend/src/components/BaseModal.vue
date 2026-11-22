<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { X } from '@lucide/vue'
const props = withDefaults(
  defineProps<{ open: boolean; title: string; wide?: boolean; busy?: boolean }>(),
  { wide: false, busy: false },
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
watch(
  () => props.open,
  async (open) => {
    await nextTick()
    if (open && !dialog.value?.open) {
      opener = document.activeElement instanceof HTMLElement ? document.activeElement : undefined
      dialog.value?.showModal()
    }
    if (!open && dialog.value?.open) {
      dialog.value.close()
      if (opener?.isConnected) opener.focus({ preventScroll: true })
      opener = undefined
    }
  },
  { immediate: true },
)
function close() {
  if (!props.busy) emit('close')
}
function keepFocus(event: KeyboardEvent) {
  if (event.key !== 'Tab' || !dialog.value) return
  // 部分浏览器反向切换焦点时会先进入浏览器工具栏；在弹窗内明确环回。
  const controls = [
    ...dialog.value.querySelectorAll<HTMLElement>(
      'button, a[href], input, select, textarea, [tabindex]',
    ),
  ].filter(
    (element) =>
      element.tabIndex >= 0 &&
      !element.matches(':disabled, [hidden]') &&
      element.getClientRects().length > 0 &&
      getComputedStyle(element).visibility !== 'hidden',
  )
  if (!controls.length) {
    event.preventDefault()
    return
  }
  const first = controls[0]!
  const last = controls[controls.length - 1]!
  const active = document.activeElement
  if (event.shiftKey && active === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && active === last) {
    event.preventDefault()
    first.focus()
  }
}
onBeforeUnmount(() => {
  dialog.value?.close()
  window.visualViewport?.removeEventListener('resize', updateVisibleHeight)
  window.removeEventListener('resize', updateVisibleHeight)
})
</script>
<template>
  <dialog
    ref="dialog"
    class="modal"
    :class="{ 'modal-wide': wide }"
    :style="{ '--visible-height': visibleHeight + 'px' }"
    :aria-busy="busy"
    :aria-label="title"
    @cancel.prevent="close"
    @keydown="keepFocus"
    @click="(e) => e.target === dialog && close()"
  >
    <div class="modal-inner" v-if="open">
      <header class="modal-header">
        <h2>{{ title }}</h2>
        <button class="icon-button" type="button" aria-label="关闭" :disabled="busy" @click="close">
          <X :size="20" />
        </button>
      </header>
      <slot />
    </div>
  </dialog>
</template>
