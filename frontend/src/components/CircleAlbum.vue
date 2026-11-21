<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { isAxiosError } from 'axios'
import { Expand, LoaderCircle, LockKeyhole } from '@lucide/vue'
import EmptyState from './EmptyState.vue'
import { api, errorMessage } from '../lib/api'
import { photoStoryTitle } from '../lib/photos'
import { useSpaceStore } from '../stores/space'
import type { CirclePhoto } from '../types'

const props = defineProps<{ circleId: number }>()
const space = useSpaceStore()
const photos = ref<CirclePhoto[]>([])
const cursor = ref<string>()
const loading = ref(false)
const error = ref('')
const retryMore = ref(false)
let active: AbortController | undefined

async function load(more = false) {
  if (more && (loading.value || !cursor.value)) return
  active?.abort()
  const controller = new AbortController()
  active = controller
  if (!more) {
    photos.value = []
    cursor.value = undefined
  }
  loading.value = true
  error.value = ''
  retryMore.value = false
  try {
    const page = await api.circlePhotos(props.circleId, cursor.value, controller.signal)
    if (controller.signal.aborted) return
    photos.value = more ? [...photos.value, ...page.items] : page.items
    cursor.value = page.nextCursor
  } catch (e) {
    if (controller.signal.aborted) return
    const noAccess = isAxiosError(e) && [401, 403, 404].includes(e.response?.status ?? 0)
    retryMore.value = more && !noAccess
    if (!retryMore.value) {
      photos.value = []
      cursor.value = undefined
    }
    error.value = errorMessage(e)
  } finally {
    if (!controller.signal.aborted) loading.value = false
  }
}

watch([() => props.circleId, () => space.refreshKey], () => void load(), { immediate: true })
onBeforeUnmount(() => active?.abort())
</script>

<template>
  <section aria-labelledby="circle-album-title" class="mt-2">
    <div class="section-heading flex-wrap gap-y-2">
      <h2 id="circle-album-title">圈子相册</h2>
      <span class="field-hint flex items-center gap-1.5"><LockKeyhole :size="12" />仅圈内可见</span>
    </div>
    <p class="field-hint mb-4">主记录和朋友补充的照片都在这里，点开可以回到对应故事。</p>
    <ul v-if="photos.length" class="grid grid-cols-2 sm:grid-cols-3 gap-3" aria-label="圈内照片">
      <li v-for="(photo, index) in photos" :key="photo.id" class="min-w-0">
        <button
          type="button"
          class="album-photo paper-panel"
          :data-photo-id="photo.id"
          :aria-label="
            '查看相册第 ' +
            (index + 1) +
            ' 张：' +
            photo.uploader.displayName +
            '上传，' +
            photoStoryTitle(photo.postTitle)
          "
          @click="space.openPhotos(photos, photo.id)"
        >
          <span class="relative block aspect-square bg-[#e7ebde]">
            <img :src="photo.url" alt="" class="size-full object-cover" loading="lazy" />
            <span class="album-expand" aria-hidden="true"><Expand :size="13" /></span>
          </span>
          <span class="block p-2.5 min-w-0">
            <span class="album-story-title block truncate">{{
              photoStoryTitle(photo.postTitle)
            }}</span>
            <span class="field-hint block truncate mt-1"
              >{{ photo.uploader.displayName }} 上传</span
            >
            <span class="field-hint block mt-0.5">{{
              photo.contributionId ? '朋友补充' : '主记录'
            }}</span>
          </span>
        </button>
      </li>
    </ul>
    <p v-if="error" class="error-text" role="alert">{{ error }}</p>
    <button v-if="error" class="button mt-3" type="button" @click="load(retryMore)">
      {{ retryMore ? '重试加载更多' : '重新加载相册' }}
    </button>
    <div v-if="loading" class="loading" role="status">
      <LoaderCircle :size="18" class="spinner" />正在翻看照片…
    </div>
    <EmptyState
      v-else-if="!error && !photos.length"
      title="相册里还没有照片"
      text="发布图文记录，或在共同回忆里补一张照片，它就会出现在这里。"
    />
    <div v-if="photos.length" class="flex items-center justify-between gap-2 mt-4">
      <span class="field-hint" aria-live="polite">已加载 {{ photos.length }} 张照片</span>
      <button
        v-if="cursor && !error"
        class="button"
        type="button"
        :disabled="loading"
        @click="load(true)"
      >
        加载更多照片
      </button>
    </div>
  </section>
</template>
