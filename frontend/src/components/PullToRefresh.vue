<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ArrowDown, LoaderCircle } from '@lucide/vue'
import {
  createTouchGesture,
  isTouchControl,
  scrollChainAtTop,
  touchElement,
} from '../lib/touch-gestures'

const props = defineProps<{ refresh: () => Promise<void>; disabled?: boolean }>()
const pulling = ref(0),
  refreshing = ref(false),
  failed = ref(false)
let touchOrigin: Element | null = null
let alive = true
const ready = computed(() => pulling.value >= 80)
const message = computed(() =>
  refreshing.value
    ? '正在刷新…'
    : failed.value
      ? '刷新失败，请下拉重试'
      : ready.value
        ? '松开刷新'
        : '下拉刷新',
)
async function refresh() {
  if (refreshing.value || props.disabled) return
  refreshing.value = true
  failed.value = false
  try {
    await props.refresh()
  } catch {
    if (alive) failed.value = true
  } finally {
    if (alive) refreshing.value = false
  }
}
const gesture = createTouchGesture({
  axis: 'y',
  threshold: 80,
  positiveOnly: true,
  canStart: (event) => {
    const element = touchElement(event)
    touchOrigin = element
    return (
      !props.disabled &&
      !refreshing.value &&
      !!element &&
      !isTouchControl(element) &&
      !element.closest('dialog, [data-no-pull-refresh]') &&
      !document.querySelector('dialog[open]') &&
      scrollChainAtTop(element)
    )
  },
  canMove: () =>
    !props.disabled &&
    !refreshing.value &&
    !!touchOrigin &&
    scrollChainAtTop(touchOrigin) &&
    !document.querySelector('dialog[open]'),
  onProgress: (distance) => {
    pulling.value = distance
  },
  onSwipe: () => {
    void refresh()
  },
})
watch(
  () => props.disabled,
  (disabled) => {
    if (disabled) gesture.reset()
  },
)
onBeforeUnmount(() => {
  alive = false
  gesture.reset()
})
</script>

<template>
  <div
    class="pull-to-refresh"
    @touchstart.passive="gesture.touchstart"
    @touchmove="gesture.touchmove"
    @touchend="gesture.touchend"
    @touchcancel="gesture.touchcancel"
  >
    <div
      class="pull-refresh-status"
      :class="{ 'is-visible': pulling > 10 || refreshing || failed }"
      :style="{ '--pull-distance': Math.min(pulling * 0.45, 48) + 'px' }"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <template v-if="pulling > 10 || refreshing || failed">
        <LoaderCircle v-if="refreshing" :size="17" class="spinner" aria-hidden="true" />
        <ArrowDown v-else :size="17" :class="{ 'pull-refresh-ready': ready }" aria-hidden="true" />
        {{ message }}
      </template>
    </div>
    <slot />
  </div>
</template>
