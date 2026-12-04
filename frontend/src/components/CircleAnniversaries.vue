<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import axios from 'axios'
import { ArrowRight, Bell, CalendarDays, History, Plus, RefreshCw } from '@lucide/vue'
import BaseModal from './BaseModal.vue'
import OccasionReminder from './OccasionReminder.vue'
import AnniversaryEditorModal from './AnniversaryEditorModal.vue'
import { api, errorMessage } from '../lib/api'
import { fullDate } from '../lib/format'
import { useSpaceStore } from '../stores/space'
import { useConfirmationStore } from '../stores/confirmation'
import type { CircleAnniversary, OccasionReminder as ReminderSettings, Post } from '../types'
const props = defineProps<{ circleId: number; archived: boolean; initialId?: number }>()
const space = useSpaceStore(),
  confirmation = useConfirmationStore()
const items = ref<CircleAnniversary[]>([]),
  selected = ref<CircleAnniversary>(),
  editing = ref<CircleAnniversary>()
const editorOpen = ref(false),
  loading = ref(false),
  busy = ref(false),
  error = ref(''),
  detailError = ref('')
const memories = ref<Post[]>([]),
  cursor = ref<number>(),
  memoryLoading = ref(false),
  memoryError = ref(''),
  retryMore = ref(false)
let serial = 0,
  detailSerial = 0,
  memorySerial = 0
let controller: AbortController | undefined, memoryController: AbortController | undefined
async function load() {
  const request = ++serial
  controller?.abort()
  controller = new AbortController()
  loading.value = true
  error.value = ''
  try {
    const result = await api.anniversaries(props.circleId, controller.signal)
    if (request !== serial) return
    items.value = result
  } catch (cause) {
    if (request !== serial) return
    error.value = errorMessage(cause)
    if (axios.isAxiosError(cause) && [401, 403, 404].includes(cause.response?.status ?? 0)) {
      items.value = []
      closeDetail()
    }
  } finally {
    if (request === serial) loading.value = false
  }
}
function closeDetail() {
  detailSerial++
  memorySerial++
  memoryController?.abort()
  selected.value = undefined
  detailError.value = ''
  busy.value = false
  memories.value = []
  cursor.value = undefined
  memoryError.value = ''
  memoryLoading.value = false
}
async function open(id: number) {
  closeDetail()
  const request = ++detailSerial
  detailError.value = ''
  try {
    const item = await api.anniversary(props.circleId, id)
    if (request !== detailSerial) return
    selected.value = item
    void loadMemories()
  } catch (cause) {
    if (request === detailSerial) error.value = errorMessage(cause)
  }
}
async function loadMemories(more = false) {
  if (!selected.value) return
  const request = ++memorySerial
  memoryController?.abort()
  memoryController = new AbortController()
  memoryLoading.value = true
  memoryError.value = ''
  retryMore.value = more
  if (!more) {
    memories.value = []
    cursor.value = undefined
  }
  try {
    const result = await api.anniversaryMemories(
      props.circleId,
      selected.value.id,
      more ? cursor.value : undefined,
      memoryController.signal,
    )
    if (request !== memorySerial) return
    memories.value = [
      ...new Map(
        (more ? [...memories.value, ...result.items] : result.items).map((item) => [item.id, item]),
      ).values(),
    ]
    cursor.value = result.nextCursor ?? undefined
    retryMore.value = false
  } catch (cause) {
    if (request !== memorySerial) return
    if (axios.isAxiosError(cause) && [401, 403, 404].includes(cause.response?.status ?? 0)) {
      closeDetail()
      error.value = errorMessage(cause)
      return
    }
    memoryError.value = errorMessage(cause)
  } finally {
    if (request === memorySerial) memoryLoading.value = false
  }
}
watch(
  () => props.circleId,
  () => {
    closeDetail()
    items.value = []
    editorOpen.value = false
    editing.value = undefined
    void load()
  },
  { immediate: true },
)
watch(
  [() => props.circleId, () => props.initialId],
  ([, id]) => {
    if (id) void open(id)
  },
  { immediate: true },
)
watch(
  () => space.refreshKey,
  () => void load(),
)
onBeforeUnmount(() => {
  serial++
  detailSerial++
  memorySerial++
  controller?.abort()
  memoryController?.abort()
})
function create() {
  editing.value = undefined
  editorOpen.value = true
}
function edit() {
  editing.value = selected.value
  closeDetail()
  editorOpen.value = true
}
async function saved(item: CircleAnniversary) {
  if (item.circleId !== props.circleId) return
  editorOpen.value = false
  editing.value = undefined
  void load()
  await open(item.id)
}
async function remove() {
  if (!selected.value?.canManage || busy.value) return
  const item = selected.value,
    request = detailSerial
  if (
    !(await confirmation.ask({
      title: '删除这个纪念日？',
      message: '纪念日和对应提醒将被删除，圈内历史记录会保留。',
      confirmLabel: '删除纪念日',
      cancelLabel: '保留',
      tone: 'danger',
    }))
  )
    return
  if (request !== detailSerial) return
  busy.value = true
  detailError.value = ''
  try {
    await api.deleteAnniversary(props.circleId, item.id, item.revision)
    if (request !== detailSerial) return
    closeDetail()
    void load()
  } catch (cause) {
    if (request === detailSerial) detailError.value = errorMessage(cause)
  } finally {
    if (request === detailSerial) busy.value = false
  }
}
function showMemory(id: number) {
  closeDetail()
  space.postId = id
}
function reminderSaved(value: ReminderSettings) {
  if (selected.value) selected.value.reminder = value
  void load()
}
</script>
<template>
  <section class="circle-anniversaries" aria-label="圈子纪念日">
    <header class="activity-section-heading">
      <div>
        <span class="activity-eyebrow">圈内纪念日</span>
        <h2>有些日子，每年都想起</h2>
        <p>把值得记住的日期，留给每一年的我们。</p>
      </div>
      <button
        v-if="!archived"
        type="button"
        class="button button-primary activity-new"
        @click="create"
      >
        <Plus :size="17" aria-hidden="true" />添加纪念日
      </button>
    </header>
    <p v-if="archived" class="activity-private">圈子已归档，纪念日仍可回看，提醒与编辑已暂停。</p>
    <div class="occasion-toolbar">
      <span
        ><CalendarDays :size="15" aria-hidden="true" />按下一次到来排序<span
          class="occasion-timezone"
        >
          · 北京时间</span
        ></span
      ><button
        type="button"
        class="icon-button"
        aria-label="刷新纪念日"
        :disabled="loading"
        @click="load"
      >
        <RefreshCw :size="16" aria-hidden="true" />
      </button>
    </div>
    <p :aria-busy="loading" v-if="loading && !items.length" class="loading" role="status">正在翻看值得记住的日子…</p>
    <div v-if="error" class="activity-load-error">
      <p class="error-text" role="alert">{{ error }}</p>
      <button class="button" :disabled="loading" @click="load">重试加载纪念日</button>
    </div>
    <div v-if="!loading && !error && !items.length" class="activity-empty">
      <span class="activity-empty-icon"><CalendarDays :size="30" aria-hidden="true" /></span>
      <h3>从一个值得记住的日子开始</h3>
      <p>第一次见面，或是一起出发的那一天。</p>
      <button v-if="!archived" class="button" @click="create">
        添加第一个纪念日<ArrowRight :size="15" aria-hidden="true" />
      </button>
    </div>
    <div class="anniversary-list">
      <article
        v-for="(item, index) in items"
        :key="item.id"
        class="anniversary-card"
        :class="{
          'anniversary-card-next': index === 0,
          'anniversary-card-today': item.daysUntil === 0,
        }"
        :data-anniversary-id="item.id"
      >
        <div class="anniversary-date-stamp" aria-hidden="true">
          <span>{{ Number(item.nextDate.slice(5, 7)) }} 月</span
          ><strong>{{ item.nextDate.slice(8, 10) }}</strong
          ><span>每年这一天</span>
        </div>
        <div class="anniversary-card-body">
          <div class="anniversary-card-kicker">
            <span v-if="index === 0" class="anniversary-next-label">{{
              item.daysUntil === 0 ? '今天的纪念' : '最近的纪念日'
            }}</span
            ><span>{{ item.years ? `第 ${item.years} 周年` : '第一次纪念' }}</span>
          </div>
          <h3>
            <button type="button" @click="open(item.id)">{{ item.title }}</button>
          </h3>
          <p class="anniversary-original">
            始于 <time :datetime="item.occurredOn">{{ fullDate(item.occurredOn) }}</time>
          </p>
          <p v-if="item.description" class="anniversary-summary">{{ item.description }}</p>
        </div>
        <div class="anniversary-countdown">
          <strong>{{ item.daysUntil === 0 ? '今天' : item.daysUntil }}</strong
          ><span>{{ item.daysUntil === 0 ? '就是这一天' : '天后再纪念' }}</span>
        </div>
        <footer class="anniversary-card-footer">
          <span
            class="anniversary-reminder-state"
            :class="{ enabled: item.reminder.enabled && !archived }"
            ><Bell :size="14" aria-hidden="true" />{{
              archived ? '提醒已暂停' : item.reminder.enabled ? '已开启个人提醒' : '尚未设置提醒'
            }}</span
          >
          <button type="button" class="text-link" @click="open(item.id)">
            查看这一天<ArrowRight :size="15" aria-hidden="true" />
          </button>
        </footer>
      </article>
    </div>
    <BaseModal
      :open="!!selected"
      title="这个纪念日"
      :busy="busy"
      class="anniversary-detail-modal occasion-detail-modal"
      mobile-full-screen
      @close="closeDetail"
    >
      <template v-if="selected">
        <div class="anniversary-detail-heading">
          <span class="activity-eyebrow"
            >{{ selected.years ? `第 ${selected.years} 周年` : '第一次纪念' }} · 每年重复</span
          >
          <h3>{{ selected.title }}</h3>
          <div class="anniversary-detail-date">
            <CalendarDays :size="19" aria-hidden="true" />
            <div>
              <span>下一次纪念</span
              ><time :datetime="selected.nextDate">{{ fullDate(selected.nextDate) }}</time>
            </div>
            <span class="anniversary-days-tag">{{
              selected.daysUntil === 0 ? '今天' : `还有 ${selected.daysUntil} 天`
            }}</span>
          </div>
          <p class="anniversary-detail-origin">
            最初在 <time :datetime="selected.occurredOn">{{ fullDate(selected.occurredOn) }}</time>
          </p>
          <p v-if="selected.description" class="anniversary-description">
            {{ selected.description }}
          </p>
          <small v-if="selected.occurredOn.endsWith('-02-29')" class="anniversary-leap-note"
            >2 月 29 日在非闰年按 2 月 28 日纪念。</small
          >
        </div>
        <div class="occasion-detail-columns">
          <OccasionReminder
            :circle-id="circleId"
            kind="anniversaries"
            :target-id="selected.id"
            :reminder="selected.reminder"
            :disabled="archived || busy"
            @saved="reminderSaved"
          />
          <section class="anniversary-memories" aria-label="这一天的历史记录">
            <div class="occasion-section-heading">
              <span class="occasion-section-icon"><History :size="18" aria-hidden="true" /></span>
              <div>
                <h4>这一天的记录</h4>
                <p class="occasion-hint">翻回往年，看看同一天发生的小事。</p>
              </div>
            </div>
            <p :aria-busy="memoryLoading" v-if="memoryLoading" class="occasion-hint" role="status">正在翻看这一天…</p>
            <p
              v-if="!memoryLoading && !memoryError && !memories.length"
              class="anniversary-memories-empty"
            >
              还没有留下这一天的记录。<span>在圈内写下带日期的回忆，就能在这里重逢。</span>
            </p>
            <button
              v-for="post in memories"
              :key="post.id"
              type="button"
              class="anniversary-memory-link"
              @click="showMemory(post.id)"
            >
              <span class="anniversary-memory-content"
                ><time :datetime="post.occurredOn">{{
                  post.occurredOn && fullDate(post.occurredOn)
                }}</time
                ><strong>{{ post.title || post.body.slice(0, 60) }}</strong></span
              ><ArrowRight :size="17" aria-hidden="true" />
            </button>
            <div v-if="memoryError">
              <p class="error-text" role="alert">{{ memoryError }}</p>
              <button
                type="button"
                class="button"
                :disabled="memoryLoading"
                @click="loadMemories(retryMore)"
              >
                重试加载历史记录
              </button>
            </div>
            <button
              v-if="cursor && !memoryError"
              type="button"
              class="button"
              :disabled="memoryLoading"
              @click="loadMemories(true)"
            >
              查看更多当天记录
            </button>
          </section>
        </div>
        <p v-if="detailError" class="error-text" role="alert">{{ detailError }}</p>
        <div v-if="selected.canManage" class="modal-footer occasion-management">
          <button class="button" :disabled="busy" @click="edit">编辑纪念日</button
          ><button class="text-link occasion-delete" :disabled="busy" @click="remove">
            删除纪念日
          </button>
        </div>
      </template>
    </BaseModal>
    <AnniversaryEditorModal
      :open="editorOpen"
      :circle-id="circleId"
      :item="editing"
      @close="editorOpen = false"
      @saved="saved"
    />
  </section>
</template>
