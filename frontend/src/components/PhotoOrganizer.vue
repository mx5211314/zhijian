<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { ArrowLeft, ArrowRight, GripVertical, X } from '@lucide/vue'
import type { Media } from '../types'
import { movePhoto } from '../lib/content-organization'
import ResponsiveImage from './ResponsiveImage.vue'
const props = withDefaults(
  defineProps<{ modelValue: Media[]; disabled?: boolean; alt?: string; removeLabel?: string; contextKey?: string | number }>(),
  { alt: '待发布照片', removeLabel: '移除照片' },
)
const emit = defineEmits<{
  'update:modelValue': [images: Media[]]
  removed: [image: Media]
  restoring: [image: Media]
  expired: [image: Media]
}>()
type RemovedPhoto = { image: Media; index: number; before?: string; after?: string; expiresAt: number }
const removed = ref<RemovedPhoto[]>([])
const recoveryError = ref('')
const recoveryTimers = new Map<string, ReturnType<typeof setTimeout>>()
function forget(id: string) {
  const item = removed.value.find((entry) => entry.image.id === id)
  clearTimeout(recoveryTimers.get(id))
  recoveryTimers.delete(id)
  removed.value = removed.value.filter((entry) => entry.image.id !== id)
  if (item) emit('expired', item.image)
}
function clearRemoved() {
  for (const id of recoveryTimers.keys()) forget(id)
  recoveryError.value = ''
}
function removePhoto(image: Media) {
  if (props.disabled) return
  const index = props.modelValue.findIndex((item) => item.id === image.id)
  if (index < 0) return
  forget(image.id)
  removed.value.push({ image: { ...image }, index, before: props.modelValue[index - 1]?.id, after: props.modelValue[index + 1]?.id, expiresAt: Date.now() + 10_000 })
  recoveryTimers.set(image.id, setTimeout(() => forget(image.id), 10_000))
  emit('removed', image)
  emit('update:modelValue', props.modelValue.filter((item) => item.id !== image.id))
}
function restorePhoto(id: string) {
  if (props.disabled) return
  const entry = removed.value.find((item) => item.image.id === id)
  if (!entry) return
  if (entry.expiresAt <= Date.now()) { forget(id); return }
  if (props.modelValue.some((item) => item.id === id)) { forget(id); return }
  if (props.modelValue.length >= 6) { recoveryError.value = '最多保留 6 张照片，请先移除一张再恢复。'; return }
  const items = [...props.modelValue]
  const after = items.findIndex((item) => item.id === entry.after)
  const before = items.findIndex((item) => item.id === entry.before)
  const index = after >= 0 ? after : before >= 0 ? before + 1 : Math.min(entry.index, items.length)
  items.splice(index, 0, entry.image)
  // 先通知本机草稿恢复原 Blob，再合并显示列表。
  emit('restoring', entry.image)
  emit('update:modelValue', items)
  forget(id)
  recoveryError.value = ''
}
watch(() => props.contextKey, clearRemoved, { flush: 'sync' })
onBeforeUnmount(clearRemoved)
const dragged = ref<string>(),
  dragging = ref(false)
let capturedPointer: number | undefined
function reorder(from: number, to: number) {
  if (!props.disabled && from !== to) emit('update:modelValue', movePhoto(props.modelValue, from, to))
}
function drop(id: string) {
  if (dragged.value)
    reorder(
      props.modelValue.findIndex((image) => image.id === dragged.value),
      props.modelValue.findIndex((image) => image.id === id),
    )
  dragged.value = undefined
  dragging.value = false
}
function pointerDown(event: PointerEvent, id: string) {
  if (props.disabled || event.pointerType === 'mouse') return
  event.preventDefault()
  capturedPointer = event.pointerId
  dragged.value = id
  dragging.value = true
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}
function pointerUp(event: PointerEvent) {
  if (!dragging.value || capturedPointer !== event.pointerId) return
  capturedPointer = undefined
  const card = document
    .elementFromPoint(event.clientX, event.clientY)
    ?.closest<HTMLElement>('[data-organizer-photo]')
  if (card?.dataset.organizerPhoto) drop(card.dataset.organizerPhoto)
  dragged.value = undefined
  dragging.value = false
}
function pointerMove(event: PointerEvent) {
  if (props.disabled || !dragging.value || capturedPointer !== event.pointerId) return
  const handle = event.currentTarget as HTMLElement
  const card = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-organizer-photo]')
  if (!card || card.closest('.photo-organizer') !== handle.closest('.photo-organizer')) return
  reorder(
    props.modelValue.findIndex((image) => image.id === dragged.value),
    props.modelValue.findIndex((image) => image.id === card.dataset.organizerPhoto),
  )
}
function cancelDrag() {
  capturedPointer = undefined
  dragging.value = false
  dragged.value = undefined
}
function pointerCancel(event: PointerEvent) {
  if (capturedPointer === event.pointerId) cancelDrag()
}
function beginDrag(event: DragEvent, id: string) {
  if (props.disabled) {
    event.preventDefault()
    return
  }
  dragged.value = id
  dragging.value = true
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', id)
  }
}
function caption(id: string, event: Event) {
  if (props.disabled) return
  const value = (event.target as HTMLInputElement).value
  emit(
    'update:modelValue',
    props.modelValue.map((image) => (image.id === id ? { ...image, caption: value } : image)),
  )
}
</script>
<template>
  <section v-if="modelValue.length || removed.length" class="photo-organizer" aria-label="照片顺序与说明">
    <p class="field-hint">拖动照片调整顺序，也可以使用前移、后移按钮。说明会和照片一起保存。</p>
    <ol class="photo-organizer-grid">
      <li
        v-for="(image, index) in modelValue"
        :key="image.id"
        :data-organizer-photo="image.id"
        :class="{ 'is-dragging': dragging && dragged === image.id }"
        @dragover.prevent
        @drop.prevent="drop(image.id)"
      >
        <div
          class="photo-organizer-image"
          :draggable="!disabled"
          @dragstart="beginDrag($event, image.id)"
          @dragend="cancelDrag"
        >
          <ResponsiveImage :src="image.url" :width="image.width" :height="image.height" :alt="alt" sizes="160px" draggable="false" />
          <span class="photo-order-number">{{ index + 1 }}</span>
          <button
            type="button"
            class="photo-drag-handle"
            :aria-label="'拖动第' + (index + 1) + '张照片'"
            :disabled="disabled"
            @pointerdown="pointerDown($event, image.id)"
            @pointermove="pointerMove"
            @pointerup="pointerUp"
            @pointercancel="pointerCancel"
          >
            <GripVertical :size="17" />
          </button>
          <button
            type="button"
            class="image-remove"
            :aria-label="removeLabel"
            :disabled="disabled"
            @click="removePhoto(image)"
          >
            <X :size="13" />
          </button>
        </div>
        <label class="field"
          ><span class="sr-only">第{{ index + 1 }}张照片说明</span
          ><input
            class="input photo-caption-input"
            :value="image.caption ?? ''"
            maxlength="300"
            placeholder="为这张照片写点说明…"
            :disabled="disabled"
            @input="caption(image.id, $event)"
        /></label>
        <div class="photo-order-controls">
          <button
            class="text-link"
            type="button"
            :aria-label="'前移第' + (index + 1) + '张照片'"
            :disabled="disabled || index === 0"
            @click="reorder(index, index - 1)"
          >
            <ArrowLeft :size="13" />前移
          </button>
          <button
            class="text-link"
            type="button"
            :aria-label="'后移第' + (index + 1) + '张照片'"
            :disabled="disabled || index + 1 === modelValue.length"
            @click="reorder(index, index + 1)"
          >
            后移<ArrowRight :size="13" />
          </button>
        </div>
      </li>
    </ol>
    <div v-for="entry in removed" :key="entry.image.id" class="photo-undo-row">
      <span role="status">已移除第 {{ entry.index + 1 }} 张照片，10 秒内可恢复。</span>
      <button type="button" class="text-link" :disabled="disabled" :aria-label="'恢复第' + (entry.index + 1) + '张照片'" @click="restorePhoto(entry.image.id)">恢复照片</button>
    </div>
    <p v-if="recoveryError" class="error-text" role="alert">{{ recoveryError }}</p>
  </section>
</template>

<style scoped>
.photo-undo-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; padding: 8px 0; font-size: 12px; color: #686f5b; }
.photo-undo-row button { min-height: 44px; }
</style>
