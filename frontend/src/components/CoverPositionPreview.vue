<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps<{ src: string; alt: string; modelValue: number; disabled?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: number] }>()
const photo = ref<HTMLImageElement>()
const dragging = ref(false)
let gesture: { element: HTMLElement; pointerId: number; startY: number; position: number; overflow: number } | undefined

function stop() {
  const previous = gesture
  gesture = undefined
  dragging.value = false
  if (previous?.element.hasPointerCapture(previous.pointerId))
    previous.element.releasePointerCapture(previous.pointerId)
}
function start(event: PointerEvent) {
  if (props.disabled || gesture || !event.isPrimary || event.button !== 0) return
  const element = event.currentTarget as HTMLElement
  const img = photo.value
  if (!img?.naturalWidth || !img.naturalHeight) return
  const bounds = element.getBoundingClientRect()
  const scale = Math.max(bounds.width / img.naturalWidth, bounds.height / img.naturalHeight)
  const overflow = img.naturalHeight * scale - bounds.height
  if (overflow <= 1) return
  event.preventDefault()
  element.setPointerCapture(event.pointerId)
  gesture = { element, pointerId: event.pointerId, startY: event.clientY, position: props.modelValue, overflow }
  dragging.value = true
}
function move(event: PointerEvent) {
  if (!gesture || event.pointerId !== gesture.pointerId || props.disabled) return
  const position = gesture.position - (event.clientY - gesture.startY) / gesture.overflow * 100
  emit('update:modelValue', Math.round(Math.max(0, Math.min(100, position))))
}
function end(event: PointerEvent) {
  if (gesture?.pointerId === event.pointerId) stop()
}
watch(() => [props.disabled, props.src], stop)
onBeforeUnmount(stop)
</script>

<template>
  <div
    class="cover-position-preview"
    :class="{ 'is-dragging': dragging }"
    :aria-disabled="disabled || undefined"
    @pointerdown="start" @pointermove="move"
    @pointerup="end" @pointercancel="end" @lostpointercapture="end"
    @touchstart.stop @touchmove.stop @touchend.stop @touchcancel.stop
  >
    <img ref="photo" :src="src" :alt="alt" :draggable="false" :style="{ objectPosition: '50% ' + modelValue + '%' }" />
    <slot />
  </div>
</template>

<style scoped>
.cover-position-preview { cursor: grab; touch-action: pan-x pinch-zoom; user-select: none; }
.cover-position-preview.is-dragging { cursor: grabbing; }
.cover-position-preview[aria-disabled='true'] { cursor: default; touch-action: auto; }
.cover-position-preview > img { width: 100%; height: 100%; object-fit: cover; pointer-events: none; }
.cover-position-preview :deep(.appearance-preview-overlay) { pointer-events: none; }
</style>
