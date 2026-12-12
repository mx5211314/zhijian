<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { ArrowLeft, History, LoaderCircle, RotateCcw } from '@lucide/vue'
import { errorMessage } from '../lib/api'
import {
  recordProtection,
  recordTime,
  versionText,
  type HistoryEntry,
} from '../lib/record-protection'
import { useConfirmationStore } from '../stores/confirmation'
import type { PostDetail } from '../types'
const props = defineProps<{ postId: number }>()
const emit = defineEmits<{ close: []; restored: [detail: PostDetail]; busy: [value: boolean] }>()
const confirmation = useConfirmationStore()
const items = ref<HistoryEntry[]>([])
const cursor = ref<number>()
const error = ref('')
const busy = ref(false)
const loading = ref(false)
const retryMore = ref(false)
let serial = 0
let disposed = false
onBeforeUnmount(() => {
  disposed = true
  serial++
  emit('busy', false)
})
const labels: Record<HistoryEntry['changeKind'], string> = {
  CREATE: '首次记录',
  BASELINE: '已留存的起点',
  EDIT: '修改文字',
  RESTORE: '恢复历史版本',
  RECOVER: '从回收站恢复',
}
async function load(more = false) {
  const request = ++serial
  loading.value = true
  error.value = ''
  retryMore.value = more
  try {
    const page = await recordProtection.history(props.postId, more ? cursor.value : undefined)
    if (request !== serial) return
    const old = more ? items.value : []
    const known = new Set(old.map((item) => item.id))
    items.value = [...old, ...page.items.filter((item) => !known.has(item.id))]
    cursor.value = page.nextCursor
  } catch (cause) {
    if (request === serial) error.value = errorMessage(cause)
  } finally {
    if (request === serial) loading.value = false
  }
}
async function restore(item: HistoryEntry) {
  if (busy.value || loading.value || !item.canRestore) return
  const postId = props.postId
  if (
    !(await confirmation.ask({
      title: '恢复这个文字版本？',
      message: '只恢复你自己的文字，并保存为新版本。照片保持当前状态，朋友的补充各自保留。',
      confirmLabel: '恢复此版本',
    }))
  )
    return
  if (disposed || busy.value || loading.value || props.postId !== postId) return
  busy.value = true
  emit('busy', true)
  error.value = ''
  try {
    const detail = await recordProtection.restoreVersion(postId, item.id, item.currentRevision)
    if (disposed || props.postId !== postId) return
    emit('restored', detail)
    await load()
  } catch (cause) {
    if (!disposed && props.postId === postId) {
      retryMore.value = false
      error.value = errorMessage(cause)
    }
  } finally {
    busy.value = false
    if (!disposed) emit('busy', false)
  }
}
watch(
  () => props.postId,
  () => {
    items.value = []
    cursor.value = undefined
    void load()
  },
  { immediate: true },
)
</script>

<template>
  <section class="record-history" aria-label="记录修改历史" :aria-busy="loading || busy">
    <button class="text-link" :disabled="busy" @click="emit('close')">
      <ArrowLeft :size="14" />返回记录
    </button>
    <h3><History :size="20" />修改历史</h3>
    <p class="history-intro">
      每个人留下自己的那一段。这里保留文字修改时间与前后版本，只有本人可以恢复自己的历史文字；上线前未保存的版本无法补回。
    </p>
    <div v-if="error" role="alert" class="history-error">
      <p class="error-text">{{ error }}</p>
      <button class="button mt-3" :disabled="loading || busy" @click="load(retryMore)">
        刷新历史
      </button>
    </div>
    <p :aria-busy="loading" v-if="loading && !items.length" class="loading" role="status">
      <LoaderCircle :size="17" class="spinner" />正在读取版本…
    </p>
    <p v-else-if="!items.length && !error" class="field-hint my-6">
      还没有留存的文字版本，下一次修改时会开始记录。
    </p>
    <ol class="history-list">
      <li v-for="item in items" :key="item.id" class="history-entry">
        <div class="history-entry-heading">
          <strong>{{ item.author.displayName }}</strong
          ><span
            >{{ item.targetType === 'POST' ? '主记录' : '共同补充' }} ·
            {{ labels[item.changeKind] }}</span
          >
        </div>
        <p class="history-time">
          <time :datetime="item.changedAt">{{ recordTime(item.changedAt) }}</time> · 第
          {{ item.revision + 1 }} 版
        </p>
        <div class="history-comparison" :class="{ 'history-single': !item.before }">
          <div v-if="item.before" class="history-before">
            <span>修改前</span>
            <p>{{ versionText(item.before) }}</p>
          </div>
          <div class="history-after">
            <span>{{ item.before ? '修改后' : '留存文字' }}</span>
            <p>{{ versionText(item.after) }}</p>
          </div>
        </div>
        <div v-if="item.canRestore" class="history-restore">
          <button class="button" :disabled="busy || loading" @click="restore(item)">
            <RotateCcw :size="13" />恢复此版本
          </button>
        </div>
      </li>
    </ol>
    <button
      v-if="cursor && !error"
      class="button w-full"
      :disabled="loading || busy"
      @click="load(true)"
    >
      {{ loading ? '正在加载…' : '查看更早的修改' }}
    </button>
  </section>
</template>

<style scoped>
.record-history {
  padding-top: 18px;
  min-width: 0;
}
.record-history h3 {
  display: flex;
  align-items: center;
  gap: 9px;
  font-size: 22px;
  color: var(--theme-ink);
  margin: 22px 0 10px;
}
.history-intro {
  font-size: 12px;
  color: var(--theme-muted);
  line-height: 1.9;
  margin-bottom: 24px;
}
.history-list {
  list-style: none;
  padding: 0;
  display: grid;
  gap: 20px;
}
.history-entry {
  min-width: 0;
  border: 1px solid var(--theme-line);
  border-radius: 15px;
  padding: 17px;
}
.history-entry-heading {
  display: flex;
  align-items: baseline;
  gap: 10px;
  flex-wrap: wrap;
  overflow-wrap: anywhere;
  color: var(--theme-ink);
}
.history-entry-heading span {
  font-size: 11px;
  color: var(--theme-muted);
}
.history-time {
  font-size: 11px;
  margin: 5px 0 15px;
  color: var(--theme-muted);
}
.history-comparison {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 10px;
}
.history-single {
  grid-template-columns: minmax(0, 1fr);
}
.history-comparison > div {
  padding: 13px;
  border-radius: 10px;
  min-width: 0;
}
.history-before {
  background: var(--theme-surface-soft);
}
.history-after {
  background: var(--theme-surface-soft);
}
.history-comparison span {
  font-size: 10px;
  color: var(--theme-muted);
  letter-spacing: 1px;
}
.history-comparison p {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-size: 12px;
  line-height: 1.9;
  color: var(--theme-ink);
  margin-top: 8px;
}
.history-restore {
  margin-top: 12px;
  display: flex;
  justify-content: flex-end;
}
.history-error {
  margin: 16px 0;
}
@media (max-width: 520px) {
  .history-comparison {
    grid-template-columns: minmax(0, 1fr);
  }
  .history-entry {
    padding: 13px;
  }
}
</style>
