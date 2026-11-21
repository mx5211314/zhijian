<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { ArrowLeft, ChevronLeft, ChevronRight, ImageOff, LoaderCircle } from '@lucide/vue'
import BaseModal from './BaseModal.vue'
import { api } from '../lib/api'
import { photoStoryTitle, storyPhotos } from '../lib/photos'
import { useSpaceStore } from '../stores/space'
import type { StoryPhoto } from '../types'

const space = useSpaceStore()
const target = computed(() => space.photoViewer?.items[space.photoViewer.index])
const index = computed(() => space.photoViewer?.index ?? 0)
const count = computed(() => space.photoViewer?.items.length ?? 0)
const photo = ref<StoryPhoto>()
const loading = ref(false)
const imageReady = ref(false)
const unavailable = ref(false)

watch(target, async (selection, _, onCleanup) => {
  photo.value = undefined
  loading.value = !!selection
  imageReady.value = false
  unavailable.value = false
  if (!selection) return
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  try {
    // 不直接复用相册缓存。退圈、删图或切换太快时不得显示上次的照片与说明。
    const detail = await api.post(selection.postId, controller.signal)
    if (controller.signal.aborted || target.value !== selection) return
    photo.value = storyPhotos(detail).find((item) => item.id === selection.id)
    unavailable.value = !photo.value
  } catch {
    if (!controller.signal.aborted) unavailable.value = true
  } finally {
    if (!controller.signal.aborted) loading.value = false
  }
})

function move(step: number) {
  const viewer = space.photoViewer
  if (!viewer) return
  const next = viewer.index + step
  if (next >= 0 && next < viewer.items.length) viewer.index = next
}
function close() {
  space.photoViewer = undefined
}
function imageFailed() {
  photo.value = undefined
  imageReady.value = false
  unavailable.value = true
}
async function backToStory() {
  const postId = photo.value?.postId
  if (!postId || !imageReady.value) return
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
    class="photo-viewer"
    @close="close"
    @keydown.left.prevent="move(-1)"
    @keydown.right.prevent="move(1)"
  >
    <figure class="m-0 min-w-0">
      <div class="photo-viewer-stage">
        <div v-if="unavailable" class="photo-viewer-feedback" role="alert">
          <ImageOff :size="22" />照片已不可用，或你没有访问权限。
        </div>
        <div v-else-if="loading || !imageReady" class="photo-viewer-feedback" role="status">
          <LoaderCircle :size="20" class="spinner" />正在打开照片…
        </div>
        <img
          v-if="photo"
          :key="photo.id"
          :src="photo.url"
          :alt="photo.uploader.displayName + '上传的照片'"
          :class="{ 'opacity-0': !imageReady }"
          @load="imageReady = true"
          @error="imageFailed"
        />
      </div>
      <figcaption v-if="photo && imageReady" class="mt-4 min-w-0" aria-live="polite">
        <div class="field-hint flex flex-wrap gap-x-2 gap-y-1">
          <span class="wrap-anywhere">{{ photo.uploader.displayName }} 上传</span>
          <span aria-hidden="true">·</span>
          <span>{{ photo.contributionId ? '朋友补充' : '主记录' }}</span>
        </div>
        <p class="text-sm font-medium text-[#3d5634] mt-1 wrap-anywhere">
          {{ photoStoryTitle(photo.postTitle) }}
        </p>
      </figcaption>
    </figure>
    <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 mt-4">
      <button v-if="photo && imageReady" class="button min-h-11" type="button" @click="backToStory">
        <ArrowLeft :size="15" />回到故事
      </button>
      <div class="flex items-center gap-2 ml-auto">
        <button
          class="button min-h-11 min-w-11 !px-2"
          type="button"
          aria-label="上一张"
          :aria-disabled="index === 0"
          @click="move(-1)"
        >
          <ChevronLeft :size="19" />
        </button>
        <span class="field-hint whitespace-nowrap" aria-live="polite"
          >{{ index + 1 }} / {{ count }}</span
        >
        <button
          class="button min-h-11 min-w-11 !px-2"
          type="button"
          aria-label="下一张"
          :aria-disabled="index + 1 >= count"
          @click="move(1)"
        >
          <ChevronRight :size="19" />
        </button>
      </div>
    </div>
  </BaseModal>
</template>
