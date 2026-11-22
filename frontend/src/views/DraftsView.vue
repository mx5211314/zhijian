<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { ArrowLeft, FilePenLine, LoaderCircle, LockKeyhole, Plus, Trash2 } from '@lucide/vue'
import { api, errorMessage } from '../lib/api'
import { relativeDate } from '../lib/format'
import { useSpaceStore } from '../stores/space'
import type { Draft } from '../types'
import EmptyState from '../components/EmptyState.vue'
const space = useSpaceStore(),
  drafts = ref<Draft[]>([]),
  loading = ref(false),
  error = ref(''),
  busy = ref<number>()
let request = 0
async function load() {
  const serial = ++request
  loading.value = true
  error.value = ''
  try {
    const data = await api.drafts()
    if (serial === request) drafts.value = data
  } catch (e) {
    if (serial === request) error.value = errorMessage(e)
  } finally {
    if (serial === request) loading.value = false
  }
}
watch(
  () => space.refreshKey,
  () => {
    void load()
  },
  { immediate: true },
)
onBeforeUnmount(() => request++)
async function open(draft: Draft) {
  if (busy.value !== undefined || loading.value) return
  busy.value = draft.id
  try {
    space.openDraft(await api.draft(draft.id))
  } catch (e) {
    space.message(errorMessage(e), true)
  } finally {
    busy.value = undefined
  }
}
async function publish(draft: Draft) {
  if (busy.value !== undefined || loading.value || !draft.canPublish) return
  const audience =
    draft.visibility === 'SELF' ? '仅自己可见' : '「' + draft.circleName + '」的圈内成员可见'
  if (!confirm('发布后' + audience + '。确定发布这份草稿吗？')) return
  busy.value = draft.id
  try {
    await api.publishDraft(draft.id, draft.revision)
    drafts.value = drafts.value.filter((item) => item.id !== draft.id)
    await space.changed()
    space.message('草稿已发布。')
  } catch (e) {
    space.message(errorMessage(e), true)
    await load()
  } finally {
    busy.value = undefined
  }
}
async function remove(draft: Draft) {
  if (busy.value !== undefined || loading.value) return
  if (!confirm('确定删除这份草稿吗？尚未发布的照片也会删除。')) return
  busy.value = draft.id
  try {
    await api.deleteDraft(draft.id, draft.revision)
    drafts.value = drafts.value.filter((item) => item.id !== draft.id)
    space.message('草稿已删除')
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = undefined
  }
}
</script>
<template>
  <RouterLink to="/profile" class="text-link mb-5"><ArrowLeft :size="13" />回到我的空间</RouterLink>
  <header class="mb-6">
    <div class="section-kicker">STORIES IN THE MAKING</div>
    <h1 class="page-title mt-3">没写完的，也先留住。</h1>
    <p class="page-description">草稿保存在服务端，只有你能看到。想好了，再发给朋友。</p>
    <button class="button button-primary mt-5" @click="space.openComposer()">
      <Plus :size="14" />写一件小事
    </button>
  </header>
  <div v-if="error" class="mb-4">
    <p role="alert" class="error-text">{{ error }}</p>
    <button class="button mt-3" :disabled="loading || busy !== undefined" @click="load">
      重新加载草稿
    </button>
  </div>
  <div v-if="loading" class="loading"><LoaderCircle :size="18" class="spinner" />正在取回草稿…</div>
  <article
    v-for="draft in drafts"
    :key="draft.id"
    class="paper-panel p-5 mb-4"
    :data-draft-id="draft.id"
  >
    <div class="flex items-start gap-3">
      <FilePenLine :size="20" class="text-[#657956] shrink-0 mt-1" />
      <div class="flex-1 min-w-0">
        <h2 class="text-[16px] text-[#435e36] font-medium">
          {{ draft.title || '还没起名字的小事' }}
        </h2>
        <p class="post-text mt-2 line-clamp-3">
          {{ draft.body || '先留了一个开头，还没写正文。' }}
        </p>
        <p class="field-hint mt-3">
          {{ draft.circleName }} · {{ relativeDate(draft.updatedAt) }}保存
        </p>
        <p v-if="!draft.canPublish" class="field-hint mt-2">
          原圈子或未发布照片已不可用；可以改为私密记录后再发布。
        </p>
      </div>
      <button
        class="icon-button"
        :aria-label="'删除草稿' + draft.title"
        :disabled="busy !== undefined || loading"
        @click="remove(draft)"
      >
        <Trash2 :size="15" />
      </button>
    </div>
    <div v-if="draft.images.length" class="flex gap-2 mt-4">
      <img
        v-for="image in draft.images.slice(0, 3)"
        :key="image.id"
        :src="image.url"
        alt="草稿照片，仅本人可见"
        class="size-16 rounded-lg"
      />
    </div>
    <div class="flex justify-between items-center mt-4">
      <span class="field-hint flex items-center gap-1"><LockKeyhole :size="11" />仅自己可见</span>
      <div class="flex gap-2">
        <button
          class="button button-small"
          :disabled="busy !== undefined || loading"
          @click="open(draft)"
        >
          继续写</button
        ><button
          class="button button-primary button-small"
          :disabled="busy !== undefined || loading || !draft.canPublish"
          @click="publish(draft)"
        >
          <LoaderCircle v-if="busy === draft.id" :size="13" class="spinner" />发布
        </button>
      </div>
    </div>
  </article>
  <EmptyState
    v-if="!loading && !error && !drafts.length"
    title="还没有没写完的小事"
    text="在发布框里点击“保存草稿”，就能在这里继续。"
  />
</template>
