<script setup lang="ts">
import { useOperationFeedback } from '../composables/use-operation-feedback'
const reportFailure = useOperationFeedback()
import { onBeforeUnmount, ref, watch } from 'vue'
import { ArrowLeft, FilePenLine, LoaderCircle, LockKeyhole, Plus, Trash2 } from '@lucide/vue'
import { api, errorMessage } from '../lib/api'
import { relativeDate } from '../lib/format'
import { DRAFT_REVISION_EVENT, recentDrafts } from '../lib/draft-autosave'
import { useSpaceStore } from '../stores/space'
import { useConfirmationStore } from '../stores/confirmation'
import { RouterLink } from 'vue-router'
import type { Draft } from '../types'
import EmptyState from '../components/EmptyState.vue'
import ResponsiveImage from '../components/ResponsiveImage.vue'
import LocalDraftList from '../components/LocalDraftList.vue'
import InstallAppButton from '../components/InstallAppButton.vue'
import PageHeader from '../components/PageHeader.vue'
const props = defineProps<{ localOnly?: boolean }>()
const space = useSpaceStore(),
  drafts = ref<Draft[]>([]),
  loading = ref(false),
  error = ref(''),
  busy = ref<number>()
const confirmation = useConfirmationStore()
let request = 0
let active = true
const deletedDraftIds = new Set<number>()
async function load() {
  if (!active || props.localOnly || !navigator.onLine) return
  const serial = ++request
  loading.value = true
  error.value = ''
  try {
    const data = await api.drafts()
    if (serial === request) drafts.value = recentDrafts(data.filter(item => !deletedDraftIds.has(item.id)))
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
function revisionChanged(event: StorageEvent) {
  if (event.key === DRAFT_REVISION_EVENT) void load()
}
window.addEventListener('storage', revisionChanged)
window.addEventListener('online', load)
onBeforeUnmount(() => {
  active = false
  request++
  window.removeEventListener('storage', revisionChanged)
  window.removeEventListener('online', load)
})
async function open(draft: Draft) {
  const report = reportFailure.capture()
  if (!active || busy.value !== undefined || loading.value) return false
  busy.value = draft.id
  try {
    const latest = await api.draft(draft.id)
    if (!active) return false
    space.openDraft(latest)
    reportFailure.clear('重试打开草稿')
  } catch (e) {
    report(e, () => open(drafts.value.find(item => item.id === draft.id) ?? draft), '重试打开草稿')
  } finally {
    if (active) busy.value = undefined
  }
}
async function publish(draft: Draft) {
  // 从最新内容进入同一个发布检查流程，避免列表快捷发布绕过检查。
  return open(draft)
}
async function remove(draft: Draft) {
  const report = reportFailure.capture()
  if (!active || busy.value !== undefined || loading.value) return false
  if (
    !(await confirmation.ask({
      title: '删除这份草稿？',
      message: '草稿内容和未发布的照片会一起删除，无法恢复。',
      confirmLabel: '删除草稿',
      tone: 'danger',
    }))
  )
    return false
  if (!active || busy.value !== undefined || loading.value) return false
  const current = drafts.value.find(item => item.id === draft.id)
  if (!current) return false
  if (current.revision !== draft.revision) {
    space.message('草稿已更新，请查看最新内容后重新确认删除。')
    return false
  }
  busy.value = draft.id
  try {
    await api.deleteDraft(draft.id, draft.revision)
    if (!active) return false
    deletedDraftIds.add(draft.id)
    drafts.value = drafts.value.filter((item) => item.id !== draft.id)
    space.message('草稿已删除')
    reportFailure.clear('重试删除草稿')
  } catch (e) {
    report(e, () => remove(drafts.value.find(item => item.id === draft.id) ?? draft), '重试删除草稿')
  } finally {
    if (active) busy.value = undefined
  }
}
</script>
<template>
  <section class="gallery-drafts-page">
  <RouterLink v-if="!localOnly" to="/profile" class="workspace-back-link"
    ><ArrowLeft :size="16" />回到我的空间</RouterLink
  >
  <PageHeader eyebrow="继续写作" title="没写完的，也先留住。" description="停止输入后自动保存，草稿按最近编辑排序。断网内容先留在本机，退出账号会清理本机草稿。">
    <template #actions>
      <button class="button button-primary" @click="space.openComposer()">
        <Plus :size="14" />记一件小事
      </button>
      <RouterLink v-if="!localOnly" to="/draft-collaborations" class="button">共同回忆协作</RouterLink>
      <InstallAppButton />
    </template>
  </PageHeader>
  <LocalDraftList />
  <div v-if="error" class="mb-4">
    <p role="alert" class="error-text">{{ error }}</p>
    <button class="button mt-3" :disabled="loading || busy !== undefined" @click="load">
      重新加载草稿
    </button>
  </div>
  <div :aria-busy="loading" role="status" v-if="loading" class="loading"><LoaderCircle :size="18" class="spinner" />正在取回草稿…</div>
  <article
    v-for="draft in drafts"
    :key="draft.id"
    class="paper-panel p-5 mb-4"
    :data-draft-id="draft.id"
  >
    <div class="flex items-start gap-3">
      <FilePenLine :size="20" class="text-[var(--theme-ink)] shrink-0 mt-1" />
      <div class="flex-1 min-w-0">
        <h2 class="text-[16px] text-[var(--theme-ink)] font-medium">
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
      <ResponsiveImage
        v-for="image in draft.images.slice(0, 3)"
        :key="image.id"
        :src="image.url"
        :width="image.width"
        :height="image.height"
        sizes="64px"
        alt="草稿照片，仅本人可见"
        class="size-16 rounded-lg"
      />
    </div>
    <div class="flex justify-between items-center mt-4">
      <span class="field-hint flex items-center gap-1"><LockKeyhole :size="11" />{{ draft.visibility === 'SELF' ? '仅自己可见' : '尚未发布 · 仅自己可见' }}</span>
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
    v-if="!localOnly && !loading && !error && !drafts.length"
    title="暂时没有草稿"
    text="写到一半的内容，可以保存在这里。"
  />
  </section>
</template>
