<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import { Check, Eraser, RotateCw, Undo2, X } from '@lucide/vue'
import type { Media } from '../types'
import ResponsiveImage from './ResponsiveImage.vue'
import { useConfirmationStore } from '../stores/confirmation'

type Tool = 'crop' | 'mosaic' | 'cover' | 'brush' | 'arrow' | 'circle' | 'text'
type Point = { x: number; y: number }
type Mark = {
  tool: Exclude<Tool, 'crop'>
  from: Point
  to: Point
  text: string
  color: string
  width: number
}
type Step =
  | { type: 'rotate' }
  | { type: 'crop'; box: { x: number; y: number; width: number; height: number } }
  | { type: 'mark'; mark: Mark }
type LoadedImage = { source: CanvasImageSource; width: number; height: number; release: () => void }
type PhotoEdit = { original: Media; file: File; width: number; height: number }

const props = withDefaults(
  defineProps<{
    photos: Media[]
    sourceFiles?: Record<string, Blob>
    disabled?: boolean
    save: (value: PhotoEdit) => Promise<boolean>
  }>(),
  {
    sourceFiles: () => ({}),
  },
)
const emit = defineEmits<{ dirty: [value: boolean]; processing: [value: boolean] }>()
const confirmation = useConfirmationStore()
const root = ref<HTMLElement>()
const reviewTrigger = ref<HTMLButtonElement>()
const confirmTrigger = ref<HTMLButtonElement>()
const workspaceId = useId()
const expanded = ref(false)
const saving = ref(false)
const selectedId = ref('')
const canvasElement = ref<HTMLCanvasElement>()
const sourceCanvas = document.createElement('canvas')
const steps = ref<Step[]>([])
const tool = ref<Tool>('crop')
const error = ref('')
const loading = ref(false)
const reviewing = ref(false)
const drawing = ref(false)
const startPoint = ref<Point>()
const endPoint = ref<Point>()
const label = ref('')
const color = ref('#cc3f32')
const brushWidth = ref(18)
const changed = computed(() => steps.value.length > 0 || Boolean(label.value.trim()))
const locked = computed(() => props.disabled || saving.value)
watch(changed, (value) => emit('dirty', value), { immediate: true })
watch(saving, (value) => emit('processing', value))
let loaded: LoadedImage | undefined
let activeObjectUrl = ''
let generation = 0

const selected = computed(() => props.photos.find((photo) => photo.id === selectedId.value))
const selectedIndex = computed(() =>
  props.photos.findIndex((photo) => photo.id === selectedId.value),
)
const markedCanvas = computed(() =>
  steps.value.some((step) => step.type === 'mark' && ['mosaic', 'cover'].includes(step.mark.tool)),
)
const toolbar: { id: Tool; name: string }[] = [
  { id: 'crop', name: '裁剪' },
  { id: 'mosaic', name: '马赛克' },
  { id: 'cover', name: '遮盖' },
  { id: 'brush', name: '涂抹' },
  { id: 'arrow', name: '箭头' },
  { id: 'circle', name: '圈选' },
  { id: 'text', name: '文字' },
]

function dropSource() {
  loaded?.release()
  loaded = undefined
  sourceCanvas.width = sourceCanvas.height = 0
  if (activeObjectUrl) URL.revokeObjectURL(activeObjectUrl)
  activeObjectUrl = ''
}
async function decode(blob: Blob, current: number): Promise<LoadedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' })
      if (current !== generation) {
        bitmap.close()
        throw new Error('照片选择已变化，请重新选择。')
      }
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        release: () => bitmap.close(),
      }
    } catch (cause) {
      if (cause instanceof Error && cause.message === '照片选择已变化，请重新选择。') throw cause
      // 浏览器缺少 ImageBitmap 时回退到原生图片解码。
    }
  }
  const url = URL.createObjectURL(blob)
  const image = new Image()
  image.src = url
  try {
    await image.decode()
    if (current !== generation) throw new Error('照片选择已变化，请重新选择。')
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      release: () => URL.revokeObjectURL(url),
    }
  } catch (cause) {
    URL.revokeObjectURL(url)
    throw cause
  }
}
function clearSession() {
  ++generation
  dropSource()
  steps.value = []
  label.value = ''
  loading.value = saving.value = drawing.value = false
  reviewing.value = false
  error.value = ''
  startPoint.value = endPoint.value = undefined
}
async function selectPhoto(photo: Media) {
  if (locked.value) return
  if (selectedId.value === photo.id && loaded) {
    expanded.value = true
    return
  }
  const previous = generation
  if (
    changed.value &&
    !(await confirmation.ask({
      title: '切换照片前还有未确认的调整',
      message: '当前照片的调整尚未替换原图。可以继续调整，或放弃这些调整后切换照片。',
      confirmLabel: '放弃调整并切换',
      cancelLabel: '继续调整',
      tone: 'danger',
    }))
  )
    return
  if (previous !== generation || locked.value || !props.photos.some((item) => item.id === photo.id))
    return
  clearSession()
  selectedId.value = photo.id
  expanded.value = true
  const current = generation
  loading.value = true
  try {
    let blob = props.sourceFiles[photo.id]
    if (!blob) {
      const response = await fetch(photo.url, { credentials: 'same-origin' })
      if (!response.ok)
        throw new Error('原照片读取失败（' + response.status + '），请检查登录状态后重试。')
      blob = await response.blob()
    }
    if (current !== generation) return
    const result = await decode(blob, current)
    if (current !== generation) {
      result.release()
      return
    }
    const scale = Math.min(
      1,
      2560 / Math.max(result.width, result.height),
      Math.sqrt(6_000_000 / (result.width * result.height)),
    )
    sourceCanvas.width = Math.max(1, Math.round(result.width * scale))
    sourceCanvas.height = Math.max(1, Math.round(result.height * scale))
    const context = sourceCanvas.getContext('2d')
    if (!context) throw new Error('浏览器无法处理这张照片，请换一个浏览器重试。')
    context.drawImage(result.source, 0, 0, sourceCanvas.width, sourceCanvas.height)
    loaded = result
    render()
  } catch (cause) {
    if (current === generation)
      error.value = cause instanceof Error ? cause.message : '照片读取失败，请重试。'
  } finally {
    if (current === generation) loading.value = false
  }
}
watch(
  () => props.photos.map((photo) => photo.id).join(','),
  () => {
    if (
      !saving.value &&
      selectedId.value &&
      !props.photos.some((photo) => photo.id === selectedId.value)
    ) {
      clearSession()
      selectedId.value = ''
      expanded.value = false
    }
  },
)
watch(steps, render, { deep: true })
watch([canvasElement, selectedId], render)

function rotate(canvas: HTMLCanvasElement) {
  const rotated = document.createElement('canvas')
  rotated.width = canvas.height
  rotated.height = canvas.width
  const context = rotated.getContext('2d')!
  context.translate(rotated.width, 0)
  context.rotate(Math.PI / 2)
  context.drawImage(canvas, 0, 0)
  return rotated
}
function crop(
  canvas: HTMLCanvasElement,
  box: { x: number; y: number; width: number; height: number },
) {
  const x = Math.max(0, Math.min(canvas.width - 1, Math.round(box.x)))
  const y = Math.max(0, Math.min(canvas.height - 1, Math.round(box.y)))
  const width = Math.max(1, Math.min(canvas.width - x, Math.round(box.width)))
  const height = Math.max(1, Math.min(canvas.height - y, Math.round(box.height)))
  const result = document.createElement('canvas')
  result.width = width
  result.height = height
  result.getContext('2d')!.drawImage(canvas, x, y, width, height, 0, 0, width, height)
  return result
}
function paintMark(context: CanvasRenderingContext2D, mark: Mark, canvas: HTMLCanvasElement) {
  const { from, to, tool: kind } = mark
  const x = Math.min(from.x, to.x),
    y = Math.min(from.y, to.y)
  const width = Math.max(1, Math.abs(to.x - from.x)),
    height = Math.max(1, Math.abs(to.y - from.y))
  if (kind === 'mosaic' || kind === 'cover') {
    context.save()
    context.beginPath()
    if (kind === 'mosaic') {
      context.rect(x, y, width, height)
      context.clip()
      const tiny = document.createElement('canvas')
      tiny.width = Math.max(1, Math.round(width / 16))
      tiny.height = Math.max(1, Math.round(height / 16))
      tiny.getContext('2d')!.drawImage(canvas, x, y, width, height, 0, 0, tiny.width, tiny.height)
      context.imageSmoothingEnabled = false
      context.drawImage(tiny, 0, 0, tiny.width, tiny.height, x, y, width, height)
    } else {
      context.fillStyle = '#101010'
      context.fillRect(x, y, width, height)
    }
    context.restore()
    return
  }
  context.save()
  context.strokeStyle = mark.color
  context.fillStyle = mark.color
  context.lineWidth = mark.width
  context.lineCap = 'round'
  context.lineJoin = 'round'
  if (kind === 'brush') {
    context.beginPath()
    context.moveTo(from.x, from.y)
    context.lineTo(to.x, to.y)
    context.stroke()
  } else if (kind === 'circle') {
    context.beginPath()
    context.ellipse(x + width / 2, y + height / 2, width / 2, height / 2, 0, 0, 2 * Math.PI)
    context.stroke()
  } else if (kind === 'arrow') {
    const angle = Math.atan2(to.y - from.y, to.x - from.x)
    const head = Math.max(16, mark.width * 2.2)
    context.beginPath()
    context.moveTo(from.x, from.y)
    context.lineTo(to.x, to.y)
    context.moveTo(to.x, to.y)
    context.lineTo(
      to.x - head * Math.cos(angle - Math.PI / 6),
      to.y - head * Math.sin(angle - Math.PI / 6),
    )
    context.moveTo(to.x, to.y)
    context.lineTo(
      to.x - head * Math.cos(angle + Math.PI / 6),
      to.y - head * Math.sin(angle + Math.PI / 6),
    )
    context.stroke()
  } else if (kind === 'text' && mark.text.trim()) {
    const size = Math.max(22, Math.round(mark.width * 1.8))
    context.font = '700 ' + size + 'px system-ui, sans-serif'
    context.lineWidth = Math.max(3, mark.width * 0.35)
    context.strokeStyle = '#111'
    context.strokeText(mark.text.trim().slice(0, 60), from.x, from.y, canvas.width * 0.8)
    context.fillText(mark.text.trim().slice(0, 60), from.x, from.y, canvas.width * 0.8)
  }
  context.restore()
}
function processedCanvas(includeDraft = false): HTMLCanvasElement | undefined {
  if (!sourceCanvas.width || !sourceCanvas.height) return
  let canvas = document.createElement('canvas')
  canvas.width = sourceCanvas.width
  canvas.height = sourceCanvas.height
  canvas.getContext('2d')!.drawImage(sourceCanvas, 0, 0)
  for (const step of steps.value) {
    if (step.type === 'rotate') canvas = rotate(canvas)
    else if (step.type === 'crop') canvas = crop(canvas, step.box)
    else paintMark(canvas.getContext('2d')!, step.mark, canvas)
  }
  if (includeDraft && drawing.value && startPoint.value && endPoint.value) {
    const mark: Mark = {
      tool: tool.value === 'crop' ? 'cover' : tool.value,
      from: startPoint.value,
      to: endPoint.value,
      text: label.value,
      color: color.value,
      width: brushWidth.value,
    }
    if (tool.value !== 'crop') paintMark(canvas.getContext('2d')!, mark, canvas)
    else {
      const context = canvas.getContext('2d')!
      const x = Math.min(mark.from.x, mark.to.x),
        y = Math.min(mark.from.y, mark.to.y)
      const width = Math.abs(mark.to.x - mark.from.x),
        height = Math.abs(mark.to.y - mark.from.y)
      context.save()
      context.fillStyle = '#10201866'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.clearRect(x, y, width, height)
      context.strokeStyle = '#fff'
      context.lineWidth = Math.max(2, canvas.width / 700)
      context.setLineDash([8, 6])
      context.strokeRect(x, y, width, height)
      context.restore()
    }
  }
  return canvas
}
function render() {
  const target = canvasElement.value
  const result = processedCanvas(drawing.value)
  if (!target || !result) return
  target.width = result.width
  target.height = result.height
  const context = target.getContext('2d')
  if (context) context.drawImage(result, 0, 0)
}
function coordinates(event: PointerEvent): Point | undefined {
  const canvas = canvasElement.value
  if (!canvas) return
  const bounds = canvas.getBoundingClientRect()
  return {
    x: Math.max(
      0,
      Math.min(canvas.width, ((event.clientX - bounds.left) * canvas.width) / bounds.width),
    ),
    y: Math.max(
      0,
      Math.min(canvas.height, ((event.clientY - bounds.top) * canvas.height) / bounds.height),
    ),
  }
}
function pointerDown(event: PointerEvent) {
  const point = coordinates(event)
  if (!point || !loaded || loading.value || reviewing.value || locked.value) return
  event.preventDefault()
  ;(event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId)
  drawing.value = true
  startPoint.value = endPoint.value = point
  render()
}
function pointerMove(event: PointerEvent) {
  if (!drawing.value || locked.value) return
  endPoint.value = coordinates(event)
  render()
}
function pointerUp(event: PointerEvent) {
  if (!drawing.value || !startPoint.value || locked.value) return
  const point = coordinates(event) ?? endPoint.value ?? startPoint.value
  const origin = startPoint.value
  drawing.value = false
  startPoint.value = endPoint.value = undefined
  if (tool.value === 'crop') {
    const box = {
      x: Math.min(origin.x, point.x),
      y: Math.min(origin.y, point.y),
      width: Math.abs(point.x - origin.x),
      height: Math.abs(point.y - origin.y),
    }
    if (box.width >= 12 && box.height >= 12) steps.value = [...steps.value, { type: 'crop', box }]
  } else if (tool.value === 'text' || Math.hypot(point.x - origin.x, point.y - origin.y) >= 3) {
    steps.value = [
      ...steps.value,
      {
        type: 'mark',
        mark: {
          tool: tool.value,
          from: origin,
          to: point,
          text: label.value,
          color: color.value,
          width: brushWidth.value,
        },
      },
    ]
  }
  render()
}
function cancelStroke() {
  drawing.value = false
  startPoint.value = endPoint.value = undefined
  render()
}
watch(
  () => props.disabled,
  (disabled) => {
    if (disabled) cancelStroke()
  },
)
function rotateRight() {
  if (!locked.value && !loading.value) steps.value = [...steps.value, { type: 'rotate' }]
}
function undo() {
  if (!locked.value) steps.value = steps.value.slice(0, -1)
}
async function showReview() {
  if (!selected.value || loading.value || locked.value) return
  if (!steps.value.length) {
    error.value = '先调整照片，再进行发布前对比。'
    return
  }
  error.value = ''
  reviewing.value = true
  await Promise.resolve()
}
async function applyEdit() {
  if (locked.value || !reviewing.value) return
  const photo = selected.value
  const canvas = processedCanvas()
  if (!photo || !canvas || !steps.value.length) return
  const current = generation
  saving.value = true
  error.value = ''
  try {
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (result) =>
          result ? resolve(result) : reject(new Error('处理后的照片导出失败，原照片未改变。')),
        'image/png',
      ),
    )
    if (current !== generation || !props.photos.some((item) => item.id === photo.id)) return
    if (blob.size > 32 * 1024 * 1024)
      throw new Error('处理后的照片超过 32 MB，请重新裁剪后再试。原照片未改变。')
    const baseName =
      (props.sourceFiles[photo.id] instanceof File
        ? (props.sourceFiles[photo.id] as File).name
        : '照片'
      ).replace(/\.[^.]*$/, '') || '照片'
    const file = new File([blob], baseName + '-编辑.png', {
      type: 'image/png',
      lastModified: Date.now(),
    })
    const saved = await props.save({
      original: photo,
      file,
      width: canvas.width,
      height: canvas.height,
    })
    if (current !== generation) return
    if (!saved) throw new Error('编辑结果未能暂存，调整仍保留，请重试。')
    clearSession()
    selectedId.value = ''
    expanded.value = false
    await nextTick()
    root.value?.focus({ preventScroll: true })
  } catch (cause) {
    if (current === generation)
      error.value = cause instanceof Error ? cause.message : '照片处理失败，调整仍然保留。'
  } finally {
    if (current === generation) saving.value = false
  }
}
async function focusControl(control?: HTMLElement) {
  await nextTick()
  control?.focus({ preventScroll: true })
  const area = control?.closest('.composer-scroll')
  const box = control?.getBoundingClientRect(),
    bounds = area?.getBoundingClientRect()
  if (area && box && bounds) {
    if (box.top < bounds.top + 12) area.scrollTop += box.top - bounds.top - 12
    else if (box.bottom > bounds.bottom - 12) area.scrollTop += box.bottom - bounds.bottom + 12
  }
}
async function cancelReview() {
  if (locked.value) return
  reviewing.value = false
  await nextTick()
  await focusControl(reviewTrigger.value)
}
async function closeEditor() {
  if (locked.value) return
  cancelStroke()
  expanded.value = false
  const trigger = [
    ...(root.value?.querySelectorAll<HTMLButtonElement>('[data-edit-photo]') ?? []),
  ].find((button) => button.dataset.editPhoto === selectedId.value)
  await focusControl(trigger)
}
function keyboard(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !expanded.value || event.defaultPrevented) return
  event.preventDefault()
  event.stopPropagation()
  if (locked.value) return
  if (drawing.value) cancelStroke()
  else if (reviewing.value) void cancelReview()
  else void closeEditor()
}
async function review() {
  if (!selected.value || locked.value) return
  expanded.value = true
  if (steps.value.length) await showReview()
  else error.value = '请先在照片上点按放置文字，或清空文字后继续保存。'
  await nextTick()
  await focusControl(reviewing.value ? confirmTrigger.value : canvasElement.value)
}
defineExpose({ review })
onBeforeUnmount(() => {
  clearSession()
  emit('dirty', false)
  emit('processing', false)
  sourceCanvas.width = sourceCanvas.height = 0
})
</script>

<template>
  <section
    v-if="photos.length"
    ref="root"
    class="photo-light-edit"
    aria-label="照片轻编辑"
    tabindex="-1"
    @keydown="keyboard"
  >
    <div class="photo-light-heading">
      <div>
        <h3>照片轻编辑</h3>
        <p>选一张照片裁剪、遮挡或标注；确认前不会上传。</p>
      </div>
      <button
        v-if="selected && expanded"
        type="button"
        class="text-link"
        :disabled="locked"
        @click="closeEditor"
      >
        收起编辑
      </button>
    </div>
    <ul class="photo-light-list">
      <li v-for="(photo, index) in photos" :key="photo.id">
        <ResponsiveImage
          :src="photo.url"
          :width="photo.width"
          :height="photo.height"
          sizes="120px"
          :alt="'第' + (index + 1) + '张照片'"
        />
        <span class="photo-light-caption">{{ photo.caption || '照片 ' + (index + 1) }}</span>
        <button
          type="button"
          class="button photo-light-select"
          :data-edit-photo="photo.id"
          :aria-label="'轻编辑第' + (index + 1) + '张照片'"
          :aria-pressed="selectedId === photo.id"
          :aria-expanded="selectedId === photo.id && expanded"
          :aria-controls="selectedId === photo.id ? workspaceId : undefined"
          :disabled="locked"
          @click="selectPhoto(photo)"
        >
          轻编辑
        </button>
      </li>
    </ul>

    <p v-if="changed" class="photo-editor-help" role="status">
      照片调整尚未确认；收起后会保留，确认替换后才会加入草稿。
    </p>
    <section
      v-if="selected"
      v-show="expanded"
      :id="workspaceId"
      class="photo-editor-workspace"
      :aria-label="'编辑第' + (selectedIndex + 1) + '张照片'"
      :aria-busy="saving"
    >
      <div class="photo-editor-toolbar">
        <button
          v-for="entry in toolbar"
          :key="entry.id"
          type="button"
          class="button photo-editor-tool"
          :class="{ 'is-active': tool === entry.id }"
          :aria-pressed="tool === entry.id"
          :disabled="locked || loading || reviewing"
          @click="tool = entry.id"
        >
          {{ entry.name }}
        </button>
        <button
          type="button"
          class="button photo-editor-tool"
          :disabled="locked || loading || reviewing"
          aria-label="顺时针旋转 90 度"
          @click="rotateRight"
        >
          <RotateCw :size="15" />旋转
        </button>
        <button
          type="button"
          class="button photo-editor-tool"
          :disabled="locked || loading || reviewing || !steps.length"
          @click="undo"
        >
          <Undo2 :size="15" />撤销
        </button>
      </div>
      <div
        v-if="tool === 'brush' || tool === 'arrow' || tool === 'circle' || tool === 'text'"
        class="photo-editor-options"
      >
        <label class="photo-editor-label"
          >颜色
          <input v-model="color" type="color" aria-label="标注颜色" :disabled="locked || reviewing"
        /></label>
        <label class="photo-editor-label"
          >粗细
          <input
            v-model.number="brushWidth"
            type="range"
            min="6"
            max="50"
            aria-label="标注粗细"
            :disabled="locked || reviewing"
        /></label>
        <label v-if="tool === 'text'" class="photo-editor-text"
          >文字说明
          <input
            v-model="label"
            class="input"
            maxlength="60"
            placeholder="写下简短说明"
            :disabled="locked || reviewing"
            @keydown.enter.prevent
        /></label>
      </div>
      <p class="photo-editor-help" role="status" aria-live="polite">
        <template v-if="reviewing"
          >发布前检查：左侧原图，右侧处理结果。确认后结果才会替换待上传照片。</template
        >
        <template v-else-if="tool === 'crop'"
          >在照片上拖出裁剪范围；旋转和裁剪可先于标注完成。</template
        >
        <template v-else-if="tool === 'mosaic'"
          >拖过需要隐藏的区域进行像素化。敏感信息请优先使用不透明遮盖。</template
        >
        <template v-else-if="tool === 'cover'"
          >拖动涂出不透明黑色遮盖，可完全盖住敏感信息。</template
        >
        <template v-else-if="tool === 'text'">填写文字后，在照片上点按放置说明。</template>
        <template v-else-if="tool === 'brush'">在照片上拖动实心画笔涂抹。</template>
        <template v-else-if="tool === 'circle'">拖动圈出需要指出的位置。</template>
        <template v-else>从起点拖至终点添加箭头。</template>
      </p>
      <p v-if="markedCanvas" class="photo-editor-privacy" role="note">
        <Eraser :size="15" />遮挡会合并进导出的照片，不保留可移除的图层。
      </p>
      <div v-if="reviewing" class="photo-editor-comparison">
        <figure>
          <img :src="selected.url" :alt="'处理前：第' + (selectedIndex + 1) + '张照片'" />
          <figcaption>处理前 · 原图</figcaption>
        </figure>
        <figure>
          <canvas
            ref="canvasElement"
            class="photo-editor-canvas is-review"
            :aria-label="'处理后预览：第' + (selectedIndex + 1) + '张照片'"
          />
          <figcaption>处理后 · {{ steps.length }} 项调整</figcaption>
        </figure>
      </div>
      <div v-else class="photo-editor-canvas-wrap">
        <p :aria-busy="loading" v-if="loading" class="photo-editor-loading" role="status">
          正在本机载入照片…
        </p>
        <canvas
          ref="canvasElement"
          class="photo-editor-canvas"
          tabindex="0"
          :class="{ 'is-loading': loading }"
          :aria-label="'编辑画布：第' + (selectedIndex + 1) + '张照片'"
          @pointerdown="pointerDown"
          @pointermove="pointerMove"
          @pointerup="pointerUp"
          @pointercancel="cancelStroke"
          @lostpointercapture="cancelStroke"
        />
      </div>
      <p v-if="error" class="error-text" role="alert">{{ error }}</p>
      <div class="photo-editor-actions">
        <button
          v-if="reviewing"
          type="button"
          class="button"
          :disabled="locked"
          @click="cancelReview"
        >
          <X :size="15" />返回调整
        </button>
        <button
          v-else
          ref="reviewTrigger"
          type="button"
          class="button"
          :disabled="locked || loading || !steps.length"
          @click="showReview"
        >
          <Check :size="15" />发布前对比
        </button>
        <button
          v-if="reviewing"
          ref="confirmTrigger"
          type="button"
          class="button button-primary"
          :disabled="locked"
          @click="applyEdit"
        >
          <Check :size="15" />{{ saving ? '正在暂存调整…' : '确认并替换照片' }}
        </button>
        <button
          type="button"
          class="text-link photo-editor-close"
          :disabled="locked"
          @click="closeEditor"
        >
          收起照片编辑
        </button>
      </div>
    </section>
  </section>
</template>

<style scoped>
.photo-light-edit {
  padding: 14px;
  border: 1px solid var(--theme-line);
  border-radius: 13px;
  background: var(--theme-surface);
  display: grid;
  gap: 12px;
  min-width: 0;
}
.photo-light-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
}
.photo-light-heading h3 {
  color: var(--theme-ink);
  font-weight: 700;
  font-size: 14px;
}
.photo-light-heading p,
.photo-editor-help,
.photo-editor-loading {
  color: var(--theme-muted);
  font-size: 12px;
  line-height: 1.55;
}
.photo-light-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
  gap: 9px;
  list-style: none;
  margin: 0;
  padding: 0;
}
.photo-light-list li {
  display: grid;
  grid-template-columns: 42px minmax(0, 1fr);
  grid-template-rows: auto auto;
  align-items: center;
  gap: 5px 9px;
  border: 1px solid var(--theme-line);
  border-radius: 9px;
  background: var(--theme-surface);
  padding: 7px;
  min-width: 0;
}
.photo-light-list img {
  grid-row: 1 / 3;
  width: 42px;
  height: 42px;
  object-fit: cover;
  border-radius: 6px;
  background: var(--theme-surface-soft);
}
.photo-light-caption {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 12px;
  color: var(--theme-muted);
}
.photo-light-select {
  min-height: 30px;
  padding: 4px 8px;
  font-size: 12px;
}
.photo-light-select[aria-pressed='true'] {
  border-color: var(--theme-line);
  background: var(--theme-surface-soft);
  color: var(--theme-ink);
}
.photo-editor-workspace {
  display: grid;
  gap: 10px;
  min-width: 0;
}
.photo-editor-toolbar,
.photo-editor-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 7px;
}
.photo-editor-tool {
  display: inline-flex;
  min-height: 36px;
  padding: 6px 10px;
  align-items: center;
  gap: 5px;
  font-size: 12px;
}
.photo-editor-tool.is-active {
  background: var(--theme-accent-soft);
  border-color: var(--theme-accent-line);
  color: var(--theme-accent);
}
.photo-editor-options {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}
.photo-editor-label {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--theme-ink);
  font-size: 12px;
}
.photo-editor-label input[type='color'] {
  width: 38px;
  height: 34px;
  border: 0;
  background: transparent;
}
.photo-editor-label input[type='range'] {
  width: 110px;
  accent-color: var(--theme-focus);
}
.photo-editor-text {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  min-width: min(100%, 220px);
  color: var(--theme-ink);
  font-size: 12px;
}
.photo-editor-text .input {
  width: min(100%, 250px);
  min-height: 38px;
  font-size: 14px;
}
.photo-editor-help {
  min-height: 20px;
  margin: 0;
}
.photo-editor-privacy {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  color: var(--theme-muted);
  font-size: 12px;
}
.photo-editor-canvas-wrap {
  position: relative;
  min-height: 100px;
  display: grid;
  place-items: center;
  border-radius: 9px;
  background-color: var(--theme-surface-soft);
  background-image:
    linear-gradient(45deg, var(--theme-surface-soft) 25%, transparent 25%),
    linear-gradient(-45deg, var(--theme-surface-soft) 25%, transparent 25%),
    linear-gradient(45deg, transparent 75%, var(--theme-surface-soft) 75%),
    linear-gradient(-45deg, transparent 75%, var(--theme-surface-soft) 75%);
  background-size: 18px 18px;
  background-position:
    0 0,
    0 9px,
    9px -9px,
    -9px 0;
  overflow: hidden;
}
.photo-editor-canvas {
  display: block;
  max-width: 100%;
  max-height: 45vh;
  object-fit: contain;
  touch-action: none;
  cursor: crosshair;
}
.photo-editor-canvas.is-loading {
  visibility: hidden;
}
.photo-editor-canvas.is-review {
  width: 100%;
  height: 100%;
  max-height: 45vh;
}
.photo-editor-loading {
  position: absolute;
}
.photo-editor-comparison {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.photo-editor-comparison figure {
  display: grid;
  align-content: start;
  gap: 6px;
  min-width: 0;
  margin: 0;
  border: 1px solid var(--theme-line);
  border-radius: 9px;
  padding: 7px;
  background: var(--theme-surface-soft);
}
.photo-editor-comparison figure img,
.photo-editor-comparison figure canvas {
  width: 100%;
  max-height: 45vh;
  object-fit: contain;
}
.photo-editor-comparison figcaption {
  color: var(--theme-muted);
  font-size: 12px;
}
.photo-editor-actions {
  justify-content: flex-end;
}
.photo-editor-actions .button {
  min-height: 40px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.photo-light-heading {
  flex-wrap: wrap;
}
.photo-light-heading > div {
  flex: 1 1 180px;
  min-width: 0;
}
.photo-light-edit button {
  min-width: 44px;
  min-height: 44px;
}
.photo-editor-text {
  min-width: 0;
  max-width: 100%;
}
.photo-editor-text .input {
  min-width: 0;
  max-width: 100%;
  min-height: 44px;
}
.photo-editor-label {
  max-width: 100%;
  min-height: 44px;
}
.photo-editor-label input[type='color'] {
  width: 44px;
  height: 44px;
}
.photo-editor-label input[type='range'] {
  min-height: 44px;
  max-width: 100%;
}
.photo-editor-close {
  margin-inline-end: auto;
}
.photo-light-edit :focus-visible {
  outline: 2px solid var(--theme-focus);
  outline-offset: 3px;
}
@media (forced-colors: active) {
  .photo-light-select[aria-pressed='true'],
  .photo-editor-tool.is-active {
    outline: 2px solid Highlight;
  }
}
@media (max-width: 520px) {
  .photo-light-edit {
    padding: 11px;
  }
  .photo-editor-comparison {
    grid-template-columns: 1fr;
  }
  .photo-editor-comparison figure canvas,
  .photo-editor-comparison figure img {
    max-height: 28vh;
  }
  .photo-editor-toolbar {
    gap: 5px;
  }
  .photo-editor-tool {
    padding: 5px 7px;
    font-size: 11px;
  }
}
</style>
