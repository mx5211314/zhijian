<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { ArrowLeft, Clock3, LoaderCircle, RotateCcw, Trash2 } from '@lucide/vue'
import { errorMessage } from '../lib/api'
import {
  recordProtection,
  recordTime,
  remainingTime,
  type TrashItem,
} from '../lib/record-protection'
import { useSpaceStore } from '../stores/space'
import { useConfirmationStore } from '../stores/confirmation'
import EmptyState from '../components/EmptyState.vue'
import PageHeader from '../components/PageHeader.vue'
const space = useSpaceStore()
const confirmation = useConfirmationStore()
const items = ref<TrashItem[]>([])
const cursor = ref<number>()
const loading = ref(false)
const busy = ref<number>()
const action = ref<'restore' | 'purge'>()
const error = ref('')
const itemErrors = ref<Record<number, string>>({})
const retryMore = ref(false)
const elapsed = ref(0)
let loadedAt = Date.now()
let serial = 0
let active = true
const timer = setInterval(() => {
  elapsed.value = Math.floor((Date.now() - loadedAt) / 1000)
}, 1000)
onBeforeUnmount(() => {
  clearInterval(timer)
  active = false
  serial++
})
async function load(more = false) {
  if (!active || busy.value !== undefined || (more && loading.value)) return
  const request = ++serial
  loading.value = true
  error.value = ''
  retryMore.value = more
  try {
    const data = await recordProtection.trash(more ? cursor.value : undefined)
    if (request !== serial) return
    // 加载下一批时先扣除旧条目经过的秒数，避免重置倒计时。
    const old = more ? items.value.map((item) => ({ ...item, remainingSeconds: left(item) })) : []
    const known = new Set(old.map((item) => item.id))
    items.value = [...old, ...data.items.filter((item) => !known.has(item.id))]
    cursor.value = data.nextCursor
    loadedAt = Date.now()
    elapsed.value = 0
  } catch (cause) {
    if (request === serial) error.value = errorMessage(cause)
  } finally {
    if (request === serial) loading.value = false
  }
}
function left(item: TrashItem) {
  return Math.max(0, item.remainingSeconds - elapsed.value)
}
async function restore(item: TrashItem) {
  if (loading.value || busy.value !== undefined || !item.canRestore || left(item) <= 0) return
  if (
    !(await confirmation.ask({
      title: item.targetType === 'POST' ? '恢复这条记录？' : '恢复这段补充？',
      message: '恢复后沿用原来的可见范围，系统会重新检查你当前的圈子权限。',
      confirmLabel: '确认恢复',
    }))
  )
    return
  if (
    !active ||
    loading.value ||
    busy.value !== undefined ||
    !items.value.some((row) => row.id === item.id)
  )
    return
  busy.value = item.id
  action.value = 'restore'
  itemErrors.value[item.id] = ''
  try {
    await recordProtection.restoreDeleted(item.targetType, item.targetId)
    if (!active) return
    items.value = items.value.filter((row) => row.id !== item.id)
    await space.changed()
    if (active) space.message('已恢复，回到原来的记录位置。')
  } catch (cause) {
    if (active) itemErrors.value[item.id] = errorMessage(cause)
  } finally {
    if (active) { busy.value = undefined; action.value = undefined }
  }
}
async function purge(item: TrashItem) {
  if (loading.value || busy.value !== undefined || !item.canPurge) return
  if (
    !(await confirmation.ask({
      title: item.targetType === 'POST' ? '永久删除这条记录？' : '永久删除这段补充？',
      message:
        item.targetType === 'POST'
          ? '永久删除后无法恢复，记录中的共同补充、评论和修改历史也会一并移除。仍被其他内容引用的图片会保留。'
          : '永久删除后无法恢复，这段补充及其修改历史将被移除。仍被其他内容引用的图片会保留。',
      confirmLabel: '确认永久删除',
      tone: 'danger',
    }))
  )
    return
  if (
    !active ||
    loading.value ||
    busy.value !== undefined ||
    !items.value.some((row) => row.id === item.id)
  )
    return
  busy.value = item.id
  action.value = 'purge'
  itemErrors.value[item.id] = ''
  try {
    await recordProtection.purgeDeleted(item.targetType, item.targetId, item.id)
    if (!active) return
    items.value = items.value.filter((row) => row.id !== item.id)
    await space.changed()
    if (active) space.message('已永久删除，无法恢复。')
  } catch (cause) {
    if (active) itemErrors.value[item.id] = errorMessage(cause)
  } finally {
    if (active) { busy.value = undefined; action.value = undefined }
  }
}
watch(
  () => space.refreshKey,
  () => {
    if (busy.value === undefined) void load()
  },
  { immediate: true },
)
</script>

<template>
  <section class="record-trash" aria-labelledby="trash-title">
    <RouterLink to="/profile" class="workspace-back-link"
      ><ArrowLeft :size="16" />回到我的空间</RouterLink
    >
    <PageHeader title-id="trash-title" eyebrow="整理与保管" title="删除回收站" description="给那些不小心删掉的片刻，留一点反悔的时间。" />
    <div class="paper-panel trash-explainer">
      <Clock3 :size="17" />
      <p>
        删除的记录和共同补充保留
        <strong>30 天</strong
        >，到期后自动清理，也可再次确认后提前永久删除。照片仅在没有其他引用时清理。圈主管理删除不能自行恢复或永久删除；审核隐藏由审核流程处理。圈内内容仍需原圈子成员权限。
      </p>
    </div>
    <div v-if="error" class="paper-panel trash-error" role="alert">
      <p class="error-text">{{ error }}</p>
      <button class="button mt-3" :disabled="loading" @click="load(retryMore)">重新加载</button>
    </div>
    <div :aria-busy="loading" v-if="loading && !items.length" class="loading" role="status">
      <LoaderCircle :size="18" class="spinner" />正在整理回收站…
    </div>
    <EmptyState
      v-else-if="!items.length && !error"
      title="这里还没有删除的记录"
      text="只有保留期内、你仍有权限查看的本人内容会出现在这里。"
    />
    <ol class="trash-list" aria-label="已删除的本人记录" :aria-busy="loading">
      <li v-for="item in items" :key="item.id" class="paper-panel trash-item">
        <div class="trash-item-meta">
          <span
            >{{ item.targetType === 'POST' ? '记录' : '我的共同补充' }} ·
            {{ item.circleName }}</span
          ><span class="trash-reason">{{
            item.reason === 'AUTHOR' ? '本人删除' : '圈主管理删除'
          }}</span>
        </div>
        <h2>{{ item.title || '一件小事' }}</h2>
        <p class="trash-preview">{{ item.preview }}</p>
        <p class="field-hint">删除于 {{ recordTime(item.deletedAt) }}</p>
        <div class="trash-item-footer">
          <span class="trash-countdown"><Clock3 :size="14" />{{ remainingTime(left(item)) }}</span>
          <div class="trash-item-actions">
            <button
              v-if="item.canRestore"
              class="button button-primary"
              :disabled="loading || busy !== undefined || left(item) <= 0"
              @click="restore(item)"
            >
              <LoaderCircle
                v-if="busy === item.id && action === 'restore'"
                :size="14"
                class="spinner"
              /><RotateCcw v-else :size="14" />恢复{{
                item.targetType === 'POST' ? '记录' : '补充'
              }}
            </button>
            <span v-else class="field-hint">{{ item.restoreBlockedReason }}</span>
            <button
              v-if="item.canPurge"
              class="button trash-purge"
              :disabled="loading || busy !== undefined"
              @click="purge(item)"
            >
              <LoaderCircle
                v-if="busy === item.id && action === 'purge'"
                :size="14"
                class="spinner"
              />
              <Trash2 v-else :size="14" />永久删除
            </button>
          </div>
        </div>
        <p class="field-hint mt-2">
          预计永久删除时间：{{ recordTime(item.purgeAfter) }}（到期后分批清理）
        </p>
        <p v-if="itemErrors[item.id]" class="error-text mt-3" role="alert">
          {{ itemErrors[item.id] }}
        </p>
      </li>
    </ol>
    <button v-if="cursor && !error" class="button w-full" :disabled="loading || busy !== undefined" @click="load(true)">
      {{ loading ? '正在加载…' : '继续查看' }}
    </button>
  </section>
</template>

<style scoped>
.record-trash {
  max-width: 760px;
  margin: 0 auto;
}
.trash-heading {
  display: flex;
  align-items: center;
  gap: 16px;
  margin: 26px 0 22px;
}
.trash-symbol {
  padding: 15px;
  border-radius: 20px;
  background: var(--theme-surface-soft);
  color: var(--theme-ink);
}
.trash-heading h1 {
  color: var(--theme-ink);
  font-size: 26px;
}
.trash-heading p {
  margin-top: 6px;
  font-size: 12px;
  color: var(--theme-muted);
  line-height: 1.7;
}
.trash-explainer {
  padding: 18px;
  display: flex;
  gap: 12px;
  color: var(--theme-ink);
  font-size: 12px;
  line-height: 1.9;
  margin-bottom: 22px;
}
.trash-explainer svg {
  flex-shrink: 0;
  margin-top: 4px;
}
.trash-list {
  list-style: none;
  padding: 0;
  display: grid;
  gap: 14px;
  margin-bottom: 18px;
}
.trash-item {
  padding: 22px;
  min-width: 0;
}
.trash-item-meta {
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 11px;
  color: var(--theme-ink);
}
.trash-reason {
  border-radius: 20px;
  padding: 3px 9px;
  background: var(--theme-surface-soft);
}
.trash-item h2 {
  font-size: 17px;
  color: var(--theme-ink);
  margin-top: 12px;
  overflow-wrap: anywhere;
}
.trash-preview {
  font-size: 13px;
  line-height: 1.9;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  margin: 10px 0 14px;
  color: var(--theme-muted);
}
.trash-item-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 16px;
}
.trash-countdown {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: var(--theme-ink);
}
.trash-item-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.trash-purge {
  color: var(--theme-danger);
}
.trash-error {
  padding: 18px;
  margin-bottom: 16px;
}
@media (max-width: 480px) {
  .trash-item {
    padding: 17px;
  }
  .trash-heading {
    gap: 12px;
  }
  .trash-heading h1 {
    font-size: 22px;
  }
}
</style>
