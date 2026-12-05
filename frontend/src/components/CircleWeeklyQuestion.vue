<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useId, watch } from 'vue'
import { Check, Leaf, LockKeyhole, Pencil, Send, Users } from '@lucide/vue'
import { isAxiosError } from 'axios'
import {
  commonHabits,
  habitEntryDate,
  type HabitDetail,
  type HabitVisibility,
} from '../lib/common-habits'
import { errorMessage } from '../lib/api'
import { accessLost, afterListPaint } from '../lib/list-loading'
import { registerUnsavedEditor } from '../lib/unsaved-changes'
import { useAuthStore } from '../stores/auth'

const props = defineProps<{ circleId: number; archived?: boolean; refreshKey: number }>()
const emit = defineEmits<{ accessLost: [] }>()
const auth = useAuthStore()
const fieldId = 'weekly-answer-' + useId()
const detail = ref<HabitDetail>()
const content = ref(''),
  visibility = ref<HabitVisibility>('SELF')
const loading = ref(false),
  busy = ref(false),
  editing = ref(false)
const error = ref(''),
  notice = ref(''),
  conflict = ref(false),
  stale = ref(false)
const reviewing = ref(false)
const mine = computed(() =>
  detail.value?.myEntries.find((entry) => entry.entryDate === detail.value?.habit.startDate),
)
const shared = computed(
  () =>
    detail.value?.entries.filter((entry) => !entry.skipped && entry.visibility === 'CIRCLE') ?? [],
)
const canWrite = computed(() => !!detail.value?.habit.canWrite && !props.archived)
const location = computed(() => ({
  path: '/circles/' + props.circleId + '/habits',
  query: { habit: String(detail.value?.habit.id ?? '') },
}))
const snapshot = () => JSON.stringify([content.value, visibility.value])
const baseline = ref(snapshot())
const dirty = computed(() => !!detail.value && snapshot() !== baseline.value)
let generation = 0,
  serial = 0
let controller: AbortController | undefined
const unregister = registerUnsavedEditor({
  active: () => !!detail.value && !!auth.user && !auth.contentHidden,
  dirty: () => dirty.value,
  busy: () => busy.value,
  snapshot,
})
function beforeUnload(event: BeforeUnloadEvent) {
  if (dirty.value || busy.value) {
    event.preventDefault()
    event.returnValue = ''
  }
}
window.addEventListener('beforeunload', beforeUnload)
function resetEditor() {
  content.value = mine.value?.skipped ? '' : (mine.value?.content ?? '')
  visibility.value = mine.value?.visibility ?? 'SELF'
  baseline.value = snapshot()
}
async function load(keepDraft = false) {
  if (busy.value || !auth.user || auth.contentHidden) return
  if (dirty.value && !keepDraft) {
    stale.value = true
    return
  }
  const scope = props.circleId,
    owner = auth.user.id,
    current = ++serial,
    version = generation
  const draft = { content: content.value, visibility: visibility.value }
  controller?.abort()
  const active = new AbortController()
  controller = active
  loading.value = true
  error.value = ''
  try {
    await afterListPaint(active.signal)
    if (active.signal.aborted) return
    const result = await commonHabits.weekly(scope, active.signal)
    if (
      active.signal.aborted ||
      current !== serial ||
      version !== generation ||
      auth.user?.id !== owner ||
      auth.contentHidden
    )
      return
    // 用户可以在后台刷新期间继续输入，已开始的请求不能重置这些文字。
    const changedDuringLoad = snapshot() !== JSON.stringify([draft.content, draft.visibility])
    const latestDraft = { content: content.value, visibility: visibility.value }
    if (
      detail.value &&
      (keepDraft || changedDuringLoad) &&
      (!result.question || result.question.habit.id !== detail.value.habit.id)
    ) {
      stale.value = true
      error.value = '本周问题已更新或不可继续填写。你的文字仍在，请复制保留后再打开新问题。'
      detail.value = { ...detail.value, habit: { ...detail.value.habit, canWrite: false } }
      return
    }
    detail.value = result.question ?? undefined
    resetEditor()
    if (detail.value && (keepDraft || changedDuringLoad)) {
      content.value = latestDraft.content
      visibility.value = latestDraft.visibility
      editing.value = true
    } else editing.value = !mine.value || !!mine.value.skipped
    conflict.value = false
    stale.value = false
    reviewing.value = keepDraft
    if (keepDraft) notice.value = '已读取已保存的版本，你正在填写的文字仍然保留。请核对后再保存。'
  } catch (cause) {
    if (active.signal.aborted || current !== serial || version !== generation) return
    if (accessLost(cause)) {
      detail.value = undefined
      content.value = ''
      emit('accessLost')
    } else error.value = errorMessage(cause)
  } finally {
    if (current === serial && version === generation) loading.value = false
  }
}
async function save() {
  if (
    !detail.value ||
    !canWrite.value ||
    busy.value ||
    loading.value ||
    !content.value.trim() ||
    conflict.value
  )
    return
  const scope = props.circleId,
    owner = auth.user?.id,
    current = generation
  const question = detail.value
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    const result = await commonHabits.save(
      scope,
      question.habit.id,
      habitEntryDate(question.habit, question.today),
      {
        revision: mine.value?.revision ?? 0,
        content: content.value.trim(),
        visibility: question.habit.visibility === 'SELF' ? 'SELF' : visibility.value,
        skipped: false,
      },
    )
    if (current !== generation || auth.user?.id !== owner || auth.contentHidden) return
    detail.value = result
    resetEditor()
    editing.value = false
    stale.value = false
    reviewing.value = false
    notice.value =
      mine.value?.visibility === 'CIRCLE' ? '已留下这句话，圈友可以看到。' : '已保存，仅自己可见。'
  } catch (cause) {
    if (current !== generation || auth.user?.id !== owner || auth.contentHidden) return
    if (accessLost(cause)) {
      detail.value = undefined
      content.value = ''
      emit('accessLost')
    } else {
      conflict.value = isAxiosError(cause) && cause.response?.status === 409
      error.value = conflict.value
        ? '这份回答已在其他页面修改。先读取已保存的版本，你的文字会保留。'
        : errorMessage(cause)
    }
  } finally {
    if (current === generation) busy.value = false
  }
}
function cancel() {
  resetEditor()
  editing.value = false
  error.value = ''
  notice.value = ''
  reviewing.value = false
  if (stale.value || conflict.value) void load()
}
function beginEdit() {
  editing.value = true
  notice.value = ''
}
watch(
  [() => props.circleId, () => auth.user?.id, () => auth.contentHidden],
  () => {
    generation++
    serial++
    controller?.abort()
    detail.value = undefined
    content.value = ''
    visibility.value = 'SELF'
    baseline.value = snapshot()
    busy.value = false
    loading.value = false
    error.value = ''
    notice.value = ''
    conflict.value = false
    stale.value = false
    reviewing.value = false
    void load()
  },
  { immediate: true, flush: 'sync' },
)
watch(
  () => props.refreshKey,
  () => {
    if (busy.value) stale.value = true
    else void load()
  },
)
onBeforeUnmount(() => {
  generation++
  serial++
  controller?.abort()
  unregister()
  window.removeEventListener('beforeunload', beforeUnload)
})
</script>

<template>
  <section
    v-if="detail || loading || error"
    class="circle-weekly-question"
    aria-label="本周聊聊"
    data-circle-home-section="weekly"
    :aria-busy="loading || busy"
  >
    <template v-if="detail">
      <header class="weekly-heading">
        <span class="weekly-kicker"><Leaf :size="16" aria-hidden="true" />本周聊聊</span>
        <RouterLink :to="location" class="text-link">往期问题与回答 →</RouterLink>
      </header>
      <h2>{{ detail.habit.prompt }}</h2>
      <form v-if="editing && (canWrite || dirty)" class="weekly-editor" @submit.prevent="save">
        <label class="sr-only" :for="fieldId">我的本周回答</label>
        <textarea
          :id="fieldId"
          v-model="content"
          class="input"
          rows="2"
          maxlength="500"
          :disabled="busy"
          :aria-describedby="fieldId + '-hint'"
          placeholder="写一句就好，想说的时候再说。"
        />
        <fieldset
          class="weekly-visibility"
          :disabled="busy || !canWrite || detail.habit.visibility === 'SELF'"
        >
          <legend class="sr-only">这句话给谁看</legend>
          <label
            ><input
              v-model="visibility"
              type="radio"
              :name="fieldId + '-visibility'"
              value="SELF"
            /><LockKeyhole :size="14" aria-hidden="true" />仅自己可见</label
          >
          <label v-if="detail.habit.visibility === 'CIRCLE'"
            ><input
              v-model="visibility"
              type="radio"
              :name="fieldId + '-visibility'"
              value="CIRCLE"
            /><Users :size="14" aria-hidden="true" />仅圈内可见</label
          >
        </fieldset>
        <div class="weekly-editor-footer">
          <p :id="fieldId + '-hint'" class="field-hint">
            {{ visibility === 'CIRCLE' ? '这句话将分享给当前圈友。' : '这句话只留给你。' }}
          </p>
          <div class="weekly-actions">
            <button type="button" class="text-link" :disabled="busy || loading" @click="cancel">
              {{ mine && !mine.skipped ? '取消修改' : '稍后再答' }}
            </button>
            <button
              type="submit"
              class="button button-primary"
              :disabled="busy || loading || !canWrite || !content.trim() || conflict"
            >
              <Send :size="15" aria-hidden="true" />{{
                busy ? '正在保存…' : mine && !mine.skipped ? '保存修改' : '留下这句话'
              }}
            </button>
          </div>
        </div>
      </form>
      <div v-else-if="mine && !mine.skipped" class="weekly-own-answer">
        <p>{{ mine.content }}</p>
        <div class="weekly-answer-meta">
          <span
            ><Check :size="14" aria-hidden="true" />{{
              mine.visibility === 'CIRCLE' ? '你的回答 · 仅圈内可见' : '你的回答 · 仅自己可见'
            }}</span
          ><button v-if="canWrite" type="button" class="text-link" @click="beginEdit">
            <Pencil :size="14" aria-hidden="true" />修改回答
          </button>
        </div>
      </div>
      <button v-else-if="canWrite" type="button" class="text-link" @click="editing = true">
        留一句话 →
      </button>
      <p v-else class="field-hint">
        {{ archived ? '圈子已归档，仍可翻阅已有回答。' : '本周问题已收好，可以翻阅已有回答。' }}
      </p>
      <div v-if="reviewing && mine && !mine.skipped" class="weekly-conflict-preview">
        <span class="field-hint">其他页面已保存的内容</span>
        <p>{{ mine.content }}</p>
      </div>
      <p v-if="notice" class="weekly-notice" role="status">{{ notice }}</p>
      <div v-if="error" class="weekly-error" role="alert">
        <p>{{ error }}</p>
        <button type="button" class="text-link" :disabled="busy || loading" @click="load(dirty)">
          {{ conflict ? '读取已保存的版本' : '重试读取问题' }}
        </button>
      </div>
      <div
        v-if="shared.some((entry) => !entry.mine)"
        class="weekly-shared"
        aria-label="圈友的本周回答"
      >
        <article v-for="entry in shared.filter((item) => !item.mine).slice(0, 2)" :key="entry.id">
          <strong>{{ entry.authorName }}</strong>
          <p>{{ entry.content }}</p>
        </article>
        <RouterLink :to="location" class="text-link">看看大家的回答 →</RouterLink>
      </div>
    </template>
    <p v-else-if="loading" class="field-hint" role="status">正在准备本周的问题…</p>
    <div v-else-if="error" class="weekly-error" role="alert">
      <p>本周问题暂时没有加载完成，你可以先看下面的记录。</p>
      <button type="button" class="text-link" @click="load()">重试读取问题</button>
    </div>
  </section>
</template>
