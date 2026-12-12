<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { socialApi, type MessageReport, type ReviewItem } from '../lib/social-api'
import { api, errorMessage } from '../lib/api'
const reports = ref<MessageReport[]>([]),
  queue = ref<ReviewItem[]>([])
const nextReport = ref<number>(),
  nextQueue = ref<number>(),
  canReview = ref(false)
const error = ref(''),
  busy = ref(false),
  loading = ref(false),
  notes = ref<Record<number, string>>({})
let mounted = true
async function load(more?: 'reports' | 'queue') {
  if (loading.value) return
  loading.value = true
  error.value = ''
  try {
    if (!more) canReview.value = (await api.moderationCapabilities()).canReview
    if (more !== 'queue') {
      const result = await socialApi.reports(more === 'reports' ? nextReport.value : undefined)
      if (!mounted) return
      reports.value = more ? [...reports.value, ...result.items] : result.items
      nextReport.value = result.nextCursor ?? undefined
    }
    if (canReview.value && more !== 'reports') {
      const result = await socialApi.reviewQueue(more === 'queue' ? nextQueue.value : undefined)
      if (!mounted) return
      queue.value = more ? [...queue.value, ...result.items] : result.items
      nextQueue.value = result.nextCursor ?? undefined
    }
  } catch (cause) {
    if (mounted) error.value = errorMessage(cause)
  } finally {
    if (mounted) loading.value = false
  }
}
async function decide(item: ReviewItem, action: 'REMOVE' | 'DISMISS') {
  if (busy.value || !notes.value[item.report.id]?.trim()) {
    error.value = '请先填写审核说明'
    return
  }
  busy.value = true
  error.value = ''
  try {
    await socialApi.review(item.report.id, action, notes.value[item.report.id]!.trim())
    if (mounted) {
      queue.value = queue.value.filter((r) => r.report.id !== item.report.id)
      delete notes.value[item.report.id]
    }
  } catch (cause) {
    if (mounted) error.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}
onMounted(() => void load())
onBeforeUnmount(() => {
  mounted = false
})
</script>
<template>
  <section class="paper-panel p-5" aria-label="私信举报记录">
    <div class="flex justify-between items-center">
      <h2 class="font-medium">私信举报</h2>
      <button class="text-link" :disabled="loading" @click="load()">刷新</button>
    </div>
    <p v-if="error" class="error-text mt-3" role="alert">{{ error }}</p>
    <p v-if="!reports.length" class="field-hint mt-4">
      {{ loading ? '正在读取…' : '还没有私信举报记录。' }}
    </p>
    <article v-for="report in reports" :key="report.id" class="py-4 border-b border-[var(--theme-line)]">
      <span class="post-tag">{{
        report.status === 'ACTIONED'
          ? '已移除'
          : report.status === 'DISMISSED'
            ? '已驳回'
            : '等待审核'
      }}</span>
      <p class="text-sm mt-2 wrap-anywhere">{{ report.details || '已举报一条私信' }}</p>
      <p v-if="report.reviewNote" class="field-hint mt-2">{{ report.reviewNote }}</p>
    </article>
    <button v-if="nextReport" class="text-link mt-4" :disabled="loading" @click="load('reports')">
      更多举报
    </button>
    <div v-if="canReview" class="mt-7">
      <h3 class="font-medium">私信审核队列</h3>
      <p class="field-hint mt-2">
        只展示被举报的单条消息，不提供完整聊天。本人相关举报不会进入自己的队列。
      </p>
      <p v-if="!queue.length" class="field-hint mt-4">暂无待处理举报。</p>
      <article v-for="item in queue" :key="item.report.id" class="py-4 border-b border-[var(--theme-line)]">
        <blockquote class="bg-[var(--theme-surface-soft)] p-4 rounded-lg text-sm whitespace-pre-wrap wrap-anywhere">
          {{ item.body }}
        </blockquote>
        <p class="field-hint mt-3">{{ item.report.reason }} · {{ item.report.details }}</p>
        <label class="field mt-3"
          ><span class="field-label">审核说明</span
          ><textarea v-model="notes[item.report.id]" class="input" maxlength="500" />
        </label>
        <div class="flex gap-3 mt-3">
          <button class="button button-small" :disabled="busy" @click="decide(item, 'REMOVE')">
            移除该消息</button
          ><button class="button button-small" :disabled="busy" @click="decide(item, 'DISMISS')">
            驳回举报
          </button>
        </div>
      </article>
      <button v-if="nextQueue" class="text-link mt-4" :disabled="loading" @click="load('queue')">
        更多待审核
      </button>
    </div>
  </section>
</template>
