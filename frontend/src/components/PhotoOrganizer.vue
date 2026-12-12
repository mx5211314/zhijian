<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { ArrowLeft, ArrowRight, Check, ChevronDown, GripVertical, X } from '@lucide/vue'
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
const reordering = ref(false)
const recoveryError = ref('')
const captionEditors = ref<string[]>([])
function toggleCaption(id: string, event: Event) {
  captionEditors.value = captionEditors.value.filter((value) => value !== id)
  if ((event.target as HTMLDetailsElement).open) captionEditors.value.push(id)
}
async function finishCaption(event: KeyboardEvent | MouseEvent) {
  if ('isComposing' in event && event.isComposing) return
  event.preventDefault()
  event.stopPropagation()
  const details = (event.currentTarget as HTMLElement).closest('details')
  if (!details) return
  details.open = false
  await nextTick()
  details.querySelector('summary')?.focus({ preventScroll: true })
}
function captionKeyboard(event: KeyboardEvent) {
  if (event.key === 'Escape' && !event.defaultPrevented) void finishCaption(event)
}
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
watch(() => props.contextKey, () => { clearRemoved(); reordering.value = false; captionEditors.value = []; cancelDrag() }, { flush: 'sync' })
watch(() => props.modelValue.length, length => { if (length < 2) { reordering.value = false; cancelDrag() } })
watch(() => props.disabled, disabled => { if (disabled) cancelDrag() })
onBeforeUnmount(clearRemoved)
const dragged = ref<string>(),
  dragging = ref(false)
let capturedPointer: number | undefined
function reorder(from: number, to: number) {
  if (reordering.value && !props.disabled && from >= 0 && to >= 0 && from !== to) emit('update:modelValue', movePhoto(props.modelValue, from, to))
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
  if (!reordering.value || props.disabled || event.pointerType === 'mouse') return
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
  if (!reordering.value || props.disabled) {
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
    <div v-if="modelValue.length > 1" class="photo-organizer-toolbar">
      <button type="button" class="text-link" :aria-expanded="reordering" :disabled="disabled" @click="reordering = !reordering; cancelDrag()">{{ reordering ? '完成排序' : '调整顺序' }}</button>
      <p v-if="reordering" class="field-hint">拖动照片，或使用前移、后移按钮。</p>
    </div>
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
          :draggable="reordering && !disabled"
          @dragstart="beginDrag($event, image.id)"
          @dragend="cancelDrag"
        >
          <ResponsiveImage :src="image.url" :width="image.width" :height="image.height" :alt="alt" sizes="160px" draggable="false" />
          <span class="photo-order-number">{{ index + 1 }}</span>
          <button
            v-if="reordering"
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
        <details class="photo-caption-editor" @toggle="toggleCaption(image.id, $event)" @keydown="captionKeyboard">
          <summary :aria-label="(captionEditors.includes(image.id) ? '收起说明' : image.caption?.trim() ? '编辑说明' : '写说明') + '，第' + (index + 1) + '张照片'">
            {{ captionEditors.includes(image.id) ? '收起说明' : image.caption?.trim() ? '编辑说明' : '写说明' }}<ChevronDown :size="14" aria-hidden="true" />
          </summary>
        <label class="field"
          ><span class="sr-only">第{{ index + 1 }}张照片说明</span
          ><input
            class="input photo-caption-input"
            :value="image.caption ?? ''"
            maxlength="300"
            placeholder="为这张照片写点说明…"
            :disabled="disabled"
            @input="caption(image.id, $event)"
            @keydown.enter="finishCaption"
        /></label>
          <p class="photo-caption-hint">说明随照片保留。</p>
          <button type="button" class="text-link photo-caption-done" :disabled="disabled" @click="finishCaption">
            <Check :size="14" aria-hidden="true" />完成说明
          </button>
        </details>
        <p v-if="image.caption?.trim()" class="photo-caption-preview">{{ image.caption }}</p>
        <div v-if="reordering" class="photo-order-controls">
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
.photo-organizer-toolbar { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 12px; }
.photo-organizer-toolbar > button { min-height: 44px; }
.photo-organizer-image { cursor: default; }
.photo-organizer-image[draggable="true"] { cursor: grab; }
.photo-caption-editor > summary { display: flex; align-items: center; min-height: 44px; cursor: pointer; font-size: 13px; color: var(--theme-ink); list-style: none; }
.photo-caption-editor > summary::-webkit-details-marker { display: none; }
.photo-caption-editor > summary { justify-content: space-between; gap: 6px; }
.photo-caption-editor > summary svg { flex-shrink: 0; }
.photo-caption-editor[open] > summary svg { transform: rotate(180deg); }
.photo-caption-editor .photo-caption-input { min-height: 44px; }
.photo-caption-hint { margin: 6px 0 0; font-size: 12px; color: var(--visual-muted, var(--theme-ink)); }
.photo-caption-done { min-height: 44px; }
.photo-caption-preview { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; white-space: pre-wrap; font-size: 13px; color: var(--theme-ink); margin-top: 0; }
.photo-caption-editor[open] + .photo-caption-preview { display: none; }
.photo-drag-handle { width: 44px; height: 44px; }
.photo-order-controls { flex-wrap: wrap; }
.photo-order-controls > button { min-width: 44px; min-height: 44px; }
.photo-organizer-image .image-remove { min-width: 44px; min-height: 44px; }
.photo-undo-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; padding: 8px 0; font-size: 12px; color: var(--theme-ink); }
.photo-undo-row button { min-height: 44px; }
</style>
