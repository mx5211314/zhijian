<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useAttrs, watch } from 'vue'
import { Image as ImageIcon, ImageOff, RotateCw } from '@lucide/vue'
import { imageSources, imageVariant } from '../lib/image-delivery'
defineOptions({ inheritAttrs: false })
const props = withDefaults(
  defineProps<{
    src: string
    alt: string
    width?: number
    height?: number
    sizes?: string
    priority?: boolean
    original?: boolean
    fallback?: 'photo' | 'cover' | 'quiet'
    retryOnParent?: boolean
    statusId?: string
  }>(),
  { sizes: '(max-width: 639px) 50vw, (max-width: 1023px) 33vw, 320px', priority: false },
)
const emit = defineEmits<{ load: [event: Event]; error: [event: Event] }>()
const attrs = useAttrs()
// 布局属性保留在占位容器；图片策略和拖动属性必须作用于真实 img。
const imageAttributes = () =>
  Object.fromEntries(
    Object.entries(attrs).filter(([key]) =>
      ['referrerpolicy', 'crossorigin', 'draggable'].includes(key.toLowerCase()),
    ),
  )
const usingOriginal = ref(false)
const source = computed(() =>
  props.original || usingOriginal.value ? props.src : imageVariant(props.src),
)
const sources = computed(() =>
  props.original || usingOriginal.value ? undefined : imageSources(props.src, props.width),
)
const state = ref<'loading' | 'ready' | 'error'>('loading')
const revision = ref(0)
const root = ref<HTMLElement>()
const photo = ref<HTMLImageElement>()
let parentControl: HTMLElement | null = null
function current(event: Event) {
  return (
    event.target === photo.value && photo.value?.dataset.imageRevision === String(revision.value)
  )
}
function loaded(event: Event) {
  if (!current(event)) return
  state.value = 'ready'
  emit('load', event)
}
function failed(event: Event) {
  if (!current(event)) return
  // 缩略图可能尚未生成或未随更新发布；原地址仍走相同鉴权，只补试一次。
  if (source.value !== props.src && !usingOriginal.value) {
    usingOriginal.value = true
    state.value = 'loading'
    revision.value++
    return
  }
  state.value = 'error'
  emit('error', event)
}
function retry() {
  state.value = 'loading'
  usingOriginal.value = false
  revision.value++
}
function retryFromParent(event: Event) {
  if (state.value !== 'error') return
  const target = event.target
  if (
    !(target instanceof Node) ||
    (!root.value?.contains(target) &&
      !(parentControl?.tagName === 'BUTTON' && target === parentControl))
  )
    return
  // 父级仍负责正常的照片/圈子操作；失败时同一个点击区先重试图片。
  event.preventDefault()
  event.stopImmediatePropagation()
  retry()
}
function bindParent() {
  parentControl?.removeEventListener('click', retryFromParent, true)
  parentControl = props.retryOnParent
    ? (root.value?.parentElement?.closest<HTMLElement>('button, a') ?? null)
    : null
  parentControl?.addEventListener('click', retryFromParent, true)
}
watch(
  () => [props.src, props.width, props.original],
  () => {
    state.value = 'loading'
    usingOriginal.value = false
    revision.value++
  },
  { flush: 'sync' },
)
watch(
  () => [props.retryOnParent, props.fallback],
  async () => {
    await nextTick()
    bindParent()
  },
)
onMounted(bindParent)
onBeforeUnmount(() => parentControl?.removeEventListener('click', retryFromParent, true))
</script>

<template>
  <span
    v-if="fallback"
    ref="root"
    v-bind="$attrs"
    class="responsive-image"
    :class="{ 'image-quiet': fallback === 'quiet', 'image-cover': fallback === 'cover' }"
    :data-image-state="state"
  >
    <!-- 由外层照片按钮引用，避免整页缩略图同时播报。 -->
    <span v-if="statusId" :id="statusId" hidden>{{
      state === 'loading' ? '照片加载中' : state === 'error' ? '照片暂时无法显示，按此重试' : ''
    }}</span>
    <img
      :key="revision"
      ref="photo"
      v-bind="imageAttributes()"
      class="responsive-image-content"
      :data-image-revision="revision"
      :src="source"
      :srcset="sources"
      :sizes="sources ? sizes : undefined"
      :alt="alt"
      :width="width"
      :height="height"
      :loading="priority ? 'eager' : 'lazy'"
      :fetchpriority="priority ? 'high' : 'auto'"
      decoding="async"
      :aria-hidden="state === 'error' ? true : undefined"
      @load="loaded"
      @error="failed"
    />
    <span v-if="state === 'loading'" class="image-placeholder" aria-hidden="true"
      ><ImageIcon v-if="fallback !== 'quiet'" :size="22" /></span
    >
    <span v-else-if="state === 'error'" class="image-failure" :aria-hidden="statusId && retryOnParent ? true : undefined">
      <span class="image-failure-copy" role="img" :aria-label="(alt || '图片') + '暂时无法显示'">
        <ImageOff :size="20" aria-hidden="true" /><span
          v-if="fallback !== 'quiet'"
          aria-hidden="true"
          >{{ fallback === 'cover' ? '封面暂时无法显示' : '照片暂时无法显示' }}</span
        >
      </span>
      <span
        v-if="retryOnParent && fallback !== 'quiet'"
        class="image-retry-label"
        aria-hidden="true"
        ><RotateCw :size="13" />点击重试</span
      >
      <button
        v-else-if="!retryOnParent && fallback !== 'quiet'"
        type="button"
        class="image-retry"
        :aria-label="'重试，重新加载' + (alt || '图片')"
        @click.stop.prevent="retry"
      >
        <RotateCw :size="14" aria-hidden="true" />重试
      </button>
    </span>
  </span>
  <img
    v-else
    :key="revision"
    ref="photo"
    v-bind="$attrs"
    :data-image-revision="revision"
    :src="source"
    :srcset="sources"
    :sizes="sources ? sizes : undefined"
    :alt="alt"
    :width="width"
    :height="height"
    :loading="priority ? 'eager' : 'lazy'"
    :fetchpriority="priority ? 'high' : 'auto'"
    decoding="async"
    @load="loaded"
    @error="failed"
  />
</template>

<style scoped>
.responsive-image {
  position: relative;
  display: block;
  min-width: 0;
  overflow: hidden;
  background: var(--theme-surface-soft);
  object-fit: cover;
}
.responsive-image > .responsive-image-content {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: inherit;
  object-position: inherit;
  transition: opacity 0.22s ease;
}
.responsive-image:not([data-image-state='ready']) > .responsive-image-content {
  opacity: 0;
}
.image-placeholder,
.image-failure {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: 4px;
  padding: 8px;
  background: var(--theme-surface-soft);
  color: var(--theme-ink);
  font-size: 13px;
  line-height: 1.5;
  text-align: center;
}
.image-placeholder {
  color: var(--theme-muted);
  background: linear-gradient(125deg, var(--theme-surface-soft), var(--theme-page));
  animation: image-placeholder-breath 1.6s ease-in-out infinite;
}
@keyframes image-placeholder-breath {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.62; }
}
@media (prefers-reduced-motion: reduce) {
  .responsive-image > .responsive-image-content { transition: none; }
  .image-placeholder { animation: none; }
}
:global(html:root[data-accessibility-reduced-motion]) .responsive-image > .responsive-image-content {
  transition: none;
}
:global(html:root[data-accessibility-reduced-motion]) .image-placeholder {
  animation: none;
}
.image-failure-copy {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}
.image-retry,
.image-retry-label {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  color: var(--theme-ink);
}
.image-retry {
  min-width: 44px;
  min-height: 44px;
  padding: 5px 10px;
  border-radius: 6px;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}
.image-retry:focus-visible {
  outline: 2px solid var(--theme-focus);
  outline-offset: 2px;
}
.image-quiet .image-failure {
  padding: 0;
}
.image-quiet .image-failure-copy > svg {
  width: 14px;
  height: 14px;
}
.image-cover .image-failure {
  flex-direction: row;
  gap: 4px 12px;
  padding: 2px 8px;
}
.image-cover .image-failure-copy {
  flex-direction: row;
  gap: 7px;
}
.image-cover .image-failure-copy > svg,
.image-cover .image-retry {
  flex-shrink: 0;
}
:root[data-accessibility-large-text] .image-failure {
  font-size: var(--ui-hint-size);
}
@media (forced-colors: active) {
  .image-placeholder,
  .image-failure {
    background: Canvas;
    color: CanvasText;
  }
  .image-retry,
  .image-retry-label {
    color: LinkText;
  }
}
</style>
