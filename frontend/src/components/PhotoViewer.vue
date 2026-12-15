<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { ArrowLeft, ChevronLeft, ChevronRight, ImageOff, LoaderCircle } from '@lucide/vue'
import BaseModal from './BaseModal.vue'
import PhotoPeople from './PhotoPeople.vue'
import { api } from '../lib/api'
import { photoStoryTitle, storyPhotos } from '../lib/photos'
import { NeighborImagePreloader } from '../lib/image-delivery'
import { useSpaceStore } from '../stores/space'
import type { StoryPhoto } from '../types'
import { createTouchGesture, isTouchControl, touchElement } from '../lib/touch-gestures'

const space = useSpaceStore()
const target = computed(() => space.photoViewer?.items[space.photoViewer.index])
const index = computed(() => space.photoViewer?.index ?? 0)
const count = computed(() => space.photoViewer?.items.length ?? 0)
const photo = ref<StoryPhoto>()
const loading = ref(false)
const imageReady = ref(false)
const unavailable = ref(false)
const circlePhoto = ref(false)
const peopleBusy = ref(false)
const figure = ref<HTMLElement>()
const retryKey = ref(0)
const preloader = new NeighborImagePreloader()
const displayUrl = ref('')
const verifiedPhotos = ref<StoryPhoto[]>([])
onBeforeUnmount(() => preloader.clear())

watch(imageReady, (ready) => {
  const viewer = space.photoViewer
  if (!ready || !viewer || !photo.value || unavailable.value) return
  const neighbors = [viewer.items[viewer.index - 1], viewer.items[viewer.index + 1]].filter(
    (item): item is NonNullable<typeof item> => !!item,
  )
  const currentPost = photo.value.postId
  const currentPhotos = verifiedPhotos.value
  void preloader.preload(neighbors, async (item, signal) => {
    const photos =
      item.postId === currentPost ? currentPhotos : storyPhotos(await api.post(item.postId, signal))
    return photos.find((candidate) => candidate.id === item.id)
  })
})

watch(
  [target, retryKey],
  async ([selection], _, onCleanup) => {
    const viewer = space.photoViewer
    preloader.retain(
      viewer
        ? viewer.items.slice(Math.max(0, viewer.index - 1), viewer.index + 2).map((item) => item.id)
        : [],
    )
    displayUrl.value = ''
    verifiedPhotos.value = []
    photo.value = undefined
    loading.value = !!selection
    imageReady.value = false
    unavailable.value = false
    circlePhoto.value = false
    peopleBusy.value = false
    if (!selection) return
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    try {
      // 不直接复用相册缓存。退圈、删图或切换太快时不得显示上次的照片与说明。
      const detail = await api.post(selection.postId, controller.signal)
      if (controller.signal.aborted || target.value !== selection) return
      verifiedPhotos.value = storyPhotos(detail)
      photo.value = verifiedPhotos.value.find((item) => item.id === selection.id)
      if (photo.value)
        displayUrl.value = preloader.get(photo.value.id, photo.value.url) || photo.value.url
      circlePhoto.value = detail.post.visibility === 'CIRCLE' && !!detail.post.circleId
      unavailable.value = !photo.value
      if (unavailable.value) preloader.clear()
    } catch {
      if (!controller.signal.aborted) {
        unavailable.value = true
        preloader.clear()
      }
    } finally {
      if (!controller.signal.aborted) loading.value = false
    }
  },
  { immediate: true, flush: 'sync' },
)

function move(step: number) {
  if (peopleBusy.value) return
  const viewer = space.photoViewer
  if (!viewer) return
  const next = viewer.index + step
  if (next >= 0 && next < viewer.items.length) viewer.index = next
}
function arrow(event: KeyboardEvent, step: number) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  if (
    event.target instanceof Element &&
    event.target.closest(
      'input, textarea, select, [contenteditable]:not([contenteditable="false"])',
    )
  )
    return
  event.preventDefault()
  move(step)
}
function close() {
  if (peopleBusy.value) return
  space.photoViewer = undefined
}
const photoGesture = createTouchGesture({
  axis: 'x',
  threshold: 56,
  canStart: (event) => {
    const element = touchElement(event)
    return (
      !!space.photoViewer &&
      !peopleBusy.value &&
      !!element?.closest('.photo-viewer-stage') &&
      !element.closest('.is-placing') &&
      !isTouchControl(element)
    )
  },
  canMove: () => !!space.photoViewer && !peopleBusy.value,
  onSwipe: (direction) => move(direction === 1 ? -1 : 1),
})
watch(target, () => photoGesture.reset())
onBeforeUnmount(photoGesture.reset)
function imageFailed() {
  preloader.clear()
  photo.value = undefined
  imageReady.value = false
  unavailable.value = true
}
function retry() {
  // 重试按钮会被卸载，将焦点留在弹窗内，方便继续 Tab 或 Escape。
  figure.value?.focus({ preventScroll: true })
  retryKey.value++
}
async function backToStory() {
  if (peopleBusy.value) return
  const postId = photo.value?.postId
  if (!postId || !imageReady.value) return
  const selected = photo.value!
  // 仅传递重新鉴权后的定位标识，详情仍重新读取。
  space.postTarget = { postId, type: 'PHOTO', id: selected.contributionId, photoId: selected.id }
  close()
  // 先收起上层原生弹窗，再打开故事，已有详情时回到原阅读位置。
  await nextTick()
  space.postId = postId
}
</script>

<template>
  <BaseModal
    :open="!!space.photoViewer"
    title="照片大图"
    wide
    mobile-full-screen
    class="photo-viewer"
    :busy="peopleBusy"
    @close="close"
    @keydown.left="arrow($event, -1)"
    @keydown.right="arrow($event, 1)"
  >
    <figure
      ref="figure"
      tabindex="-1"
      class="m-0 min-w-0"
      @touchstart.passive="photoGesture.touchstart"
      @touchmove="photoGesture.touchmove"
      @touchend="photoGesture.touchend"
      @touchcancel="photoGesture.touchcancel"
    >
      <PhotoPeople
        v-if="photo && circlePhoto && !unavailable"
        :key="photo.id"
        :photo="photo"
        :source="displayUrl"
        @ready="imageReady = true"
        @unavailable="imageFailed"
        @busy="peopleBusy = $event"
      />
      <div v-else class="photo-viewer-stage" :aria-busy="!unavailable && (loading || !imageReady)">
        <div v-if="unavailable" class="photo-viewer-feedback">
          <ImageOff :size="22" aria-hidden="true" />
          <span role="alert">照片已不可用，或你没有访问权限。</span>
          <button type="button" class="button min-h-11" @click="retry">重试加载照片</button>
        </div>
        <div
          v-else-if="loading || !imageReady"
          class="photo-viewer-feedback"
          role="status"
          aria-label="正在打开照片"
        >
          <LoaderCircle :size="20" class="spinner" aria-hidden="true" />正在打开照片…
        </div>
        <img
          v-if="photo"
          :key="photo.id"
          :src="displayUrl"
          :aria-hidden="!imageReady || undefined"
          loading="eager"
          fetchpriority="high"
          decoding="async"
          :alt="
            photo.caption?.trim() ||
            photo.uploader.displayName + '上传的照片，第' + (index + 1) + '张'
          "
          :class="{ 'opacity-0': !imageReady }"
          @load="imageReady = true"
          @error="imageFailed"
        />
      </div>
      <figcaption v-if="photo && imageReady" class="mt-4 min-w-0" aria-live="polite">
        <p v-if="photo.caption" class="post-text mb-3 wrap-anywhere">{{ photo.caption }}</p>
        <div class="field-hint flex flex-wrap gap-x-2 gap-y-1">
          <span class="wrap-anywhere">{{ photo.uploader.displayName }} 上传</span>
          <span aria-hidden="true">·</span>
          <span>{{ photo.contributionId ? '朋友补充' : '主记录' }}</span>
        </div>
        <p class="text-sm font-medium text-[var(--theme-ink)] mt-1 wrap-anywhere">
          {{ photoStoryTitle(photo.postTitle) }}
        </p>
      </figcaption>
    </figure>
    <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 mt-4">
      <button
        v-if="photo && imageReady"
        class="button min-h-11"
        type="button"
        :disabled="peopleBusy"
        @click="backToStory"
      >
        <ArrowLeft :size="15" />回到故事
      </button>
      <div v-if="count > 1" class="flex items-center gap-2 ml-auto">
        <button
          class="button min-h-11 min-w-11 !px-2"
          type="button"
          aria-label="上一张"
          :disabled="index === 0 || peopleBusy"
          @click="move(-1)"
        >
          <ChevronLeft :size="19" />
        </button>
        <span
          class="field-hint whitespace-nowrap"
          aria-live="polite"
          :aria-label="'第' + (index + 1) + '张，共' + count + '张照片'"
          >{{ index + 1 }} / {{ count }}</span
        >
        <button
          class="button min-h-11 min-w-11 !px-2"
          type="button"
          aria-label="下一张"
          :disabled="index + 1 >= count || peopleBusy"
          @click="move(1)"
        >
          <ChevronRight :size="19" />
        </button>
      </div>
    </div>
  </BaseModal>
</template>
