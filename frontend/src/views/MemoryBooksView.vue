<script setup lang="ts">
import AppSelect from '../components/AppSelect.vue'
import ResponsiveImage from '../components/ResponsiveImage.vue'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { onBeforeRouteLeave, useRoute } from 'vue-router'
import {
  ArrowLeft,
  ArrowDown,
  ArrowUp,
  BookOpen,
  CalendarDays,
  Check,
  Download,
  LoaderCircle,
  Plus,
  Trash2,
} from '@lucide/vue'
import { api, errorMessage } from '../lib/api'
import {
  bookEdit,
  memoryBooks,
  moveBookItem,
  periodRange,
  type BookDetail,
  type BookEdit,
  type BookKind,
  type MemoryBook,
  type MemorySource,
} from '../lib/memory-books'
import { fullDate } from '../lib/format'
import { useAuthStore } from '../stores/auth'
import { useConfirmationStore } from '../stores/confirmation'
import type { Circle, Member } from '../types'
import BaseModal from '../components/BaseModal.vue'
import MemoryBookOutputPanel from '../components/MemoryBookOutputPanel.vue'
import DatePicker from '../components/DatePicker.vue'
import '../styles/memory-books.css'
import PageHeader from '../components/PageHeader.vue'
import PageSteps from '../components/PageSteps.vue'

const auth = useAuthStore(),
  confirmation = useConfirmationStore()
const route = useRoute()
const participantName = ref(''),
  participantChoice = ref(''),
  outputAllowed = ref(false),
  topicTimeFilter = ref(false)
const books = ref<MemoryBook[]>([]),
  circles = ref<Circle[]>([]),
  detail = ref<BookDetail>(),
  editor = ref<BookEdit>()
const members = ref<Member[]>([]),
  busy = ref(false),
  loading = ref(false),
  error = ref(''),
  feedback = ref('')
const newOpen = ref(false),
  kind = ref<BookKind>('MONTHLY'),
  circle = ref(''),
  title = ref(''),
  generate = ref(true)
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date())
const month = ref(today.slice(0, 7)),
  year = ref(today.slice(0, 4)),
  from = ref(today.slice(0, 4) + '-01-01'),
  to = ref(today)
const sourcesOpen = ref(false),
  sources = ref<MemorySource[]>([]),
  sourceSearch = ref(''),
  sourceCursor = ref<number>(),
  sourceLoading = ref(false)
const invitee = ref(''),
  confirmed = ref(false),
  preview = ref(false),
  dirty = ref(false)
let alive = true,
  selectionSerial = 0,
  sourceSerial = 0
onBeforeUnmount(() => {
  alive = false
  selectionSerial++
  sourceSerial++
})
const statusText = { DRAFT: '待确认草稿', SAVED: '仅自己保存', SHARED: '已分享给圈友' }
const kindOptions = [
  { value: 'MONTHLY', label: '每月回顾' },
  { value: 'YEARLY', label: '年度回顾' },
  { value: 'TOPIC', label: '专题回忆册' },
]
const circleOptions = computed(() => [
  { value: '', label: '本人全部可读范围 · 仅自己' },
  ...circles.value.map((c) => ({ value: String(c.id), label: c.name })),
])
const entryMap = computed(() => new Map(detail.value?.entries.map((e) => [e.id, e]) ?? []))
const editedPhotos = computed(
  () =>
    editor.value?.entries.flatMap(
      (e) =>
        entryMap.value.get(e.id)?.availableImages.filter((m) => e.mediaIds.includes(m.id)) ?? [],
    ) ?? [],
)
const cover = computed(() => editedPhotos.value.find((m) => m.id === editor.value?.coverMediaId))
const eligibleMembers = computed(() =>
  members.value.filter(
    (m) =>
      m.user.id !== auth.user?.id && !detail.value?.invitations.some((i) => i.userId === m.user.id),
  ),
)
const hasUnavailable = computed(
  () => editor.value?.entries.some((e) => !entryMap.value.get(e.id)?.available) ?? false,
)
function markDirty() {
  dirty.value = true
  confirmed.value = false
  feedback.value = ''
}
function addParticipant(name: string) {
  const value = name.trim()
  if (!value || !editor.value || value.length > 40 || editor.value.participants.length >= 30) return
  if (!editor.value.participants.includes(value)) {
    editor.value.participants.push(value)
    markDirty()
  }
  participantName.value = ''
  participantChoice.value = ''
}
function removeParticipant(index: number) {
  if (!editor.value || busy.value) return
  editor.value.participants.splice(index, 1)
  markDirty()
}
function apply(result: BookDetail) {
  detail.value = result
  editor.value = bookEdit(result)
  dirty.value = false
  confirmed.value = false
  books.value = [result.book, ...books.value.filter((b) => b.id !== result.book.id)]
}
async function perform(action: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  feedback.value = ''
  try {
    await action()
  } catch (cause) {
    if (alive) error.value = errorMessage(cause)
  } finally {
    if (alive) busy.value = false
  }
}
async function load() {
  loading.value = true
  error.value = ''
  try {
    const [list, scope] = await Promise.all([memoryBooks.list(), api.circles()])
    if (!alive) return
    books.value = list
    circles.value = scope
  } catch (cause) {
    if (alive) error.value = errorMessage(cause)
  } finally {
    if (alive) loading.value = false
  }
}
async function mayLeave() {
  return (
    !dirty.value ||
    confirmation.ask({
      title: '离开当前编辑？',
      message: '这次调整还没有保存为草稿，离开后会丢失。',
      confirmLabel: '放弃本次调整',
    })
  )
}
onBeforeRouteLeave(() => mayLeave())
async function openBook(id: number) {
  if (!(await mayLeave())) return
  const request = ++selectionSerial
  await perform(async () => {
    const result = await memoryBooks.detail(id)
    if (!alive || request !== selectionSerial) return
    apply(result)
    preview.value = !result.canEdit
    members.value = []
    if (result.book.circleId && result.canEdit) {
      const list = await api.members(result.book.circleId)
      if (alive && request === selectionSerial) members.value = list
    }
  })
}
async function back() {
  if (await mayLeave()) {
    selectionSerial++
    detail.value = undefined
    editor.value = undefined
    dirty.value = false
    error.value = ''
    await load()
  }
}
async function create() {
  await perform(async () => {
    const range =
      kind.value === 'TOPIC'
        ? topicTimeFilter.value
          ? { from: from.value, to: to.value }
          : {}
        : periodRange(kind.value, kind.value === 'MONTHLY' ? month.value : year.value)
    const fallback =
      kind.value === 'MONTHLY'
        ? month.value + ' 月度回顾'
        : kind.value === 'YEARLY'
          ? year.value + ' 年度回顾'
          : '我们的专题回忆册'
    const result = await memoryBooks.create({
      kind: kind.value,
      title: title.value.trim() || fallback,
      circleId: circle.value ? Number(circle.value) : undefined,
      ...range,
      generate: generate.value,
    })
    if (!alive) return
    apply(result)
    newOpen.value = false
    preview.value = false
    members.value = result.book.circleId ? await api.members(result.book.circleId) : []
  })
}
async function persist() {
  if (!detail.value || !editor.value) return
  apply(await memoryBooks.edit(detail.value.book.id, editor.value))
}
async function saveDraft() {
  await perform(async () => {
    await persist()
    feedback.value = '草稿已更新，确认后才能正式保存或分享。'
  })
}
async function confirmBook(share: boolean) {
  if (!confirmed.value || !detail.value || !editor.value) return
  await perform(async () => {
    // 确认针对眼前的编辑内容；草稿变更保存后用新 revision 完成同一次本人确认。
    if (dirty.value) await persist()
    apply(await memoryBooks.confirm(detail.value!.book.id, detail.value!.book.revision, share))
    preview.value = true
    feedback.value = share ? '已分享给这个圈子的当前圈友。' : '已确认保存，仅自己可见。'
  })
}
function move(index: number, delta: number) {
  if (editor.value) {
    moveBookItem(editor.value.entries, index, delta)
    markDirty()
  }
}
function removeEntry(index: number) {
  editor.value?.entries.splice(index, 1)
  if (
    editor.value?.coverMediaId &&
    !editedPhotos.value.some((m) => m.id === editor.value?.coverMediaId)
  )
    editor.value.coverMediaId = null
  markDirty()
}
function togglePhoto(index: number, id: string) {
  const entry = editor.value?.entries[index]
  if (!entry) return
  entry.mediaIds = entry.mediaIds.includes(id)
    ? entry.mediaIds.filter((value) => value !== id)
    : [...entry.mediaIds, id]
  if (editor.value?.coverMediaId === id && !entry.mediaIds.includes(id))
    editor.value.coverMediaId = null
  markDirty()
}
function movePhoto(ids: string[], index: number) {
  moveBookItem(ids, index, -1)
  markDirty()
}
function closeSources() {
  sourcesOpen.value = false
  sourceSerial++
}
async function openSources() {
  if (!detail.value || busy.value) return
  if (dirty.value) {
    await saveDraft()
    if (dirty.value) return
  }
  sourcesOpen.value = true
  outputAllowed.value = false
  sourceSearch.value = ''
  sources.value = []
  sourceCursor.value = undefined
  await loadSources()
}
async function loadSources(more = false) {
  if (!detail.value) return
  const request = ++sourceSerial
  sourceLoading.value = true
  error.value = ''
  try {
    const result = await memoryBooks.sources({
      circleId: detail.value.book.circleId,
      from: detail.value.from,
      to: detail.value.to,
      search: sourceSearch.value || undefined,
      cursor: more ? sourceCursor.value : undefined,
    })
    if (!alive || request !== sourceSerial) return
    sources.value = more ? [...sources.value, ...result.items] : result.items
    sourceCursor.value = result.nextCursor
  } catch (cause) {
    if (request === sourceSerial) error.value = errorMessage(cause)
  } finally {
    if (request === sourceSerial) sourceLoading.value = false
  }
}
async function addSource(source: MemorySource) {
  if (!detail.value) return
  await perform(async () => {
    const result = detail.value!.canSubmit
      ? await memoryBooks.submit(detail.value!.book.id, source, outputAllowed.value)
      : await memoryBooks.add(detail.value!.book.id, detail.value!.book.revision, source)
    apply(result)
    sourcesOpen.value = false
    feedback.value = result.canSubmit ? '已提交，等待册主确认收录。' : '已加入草稿。'
  })
}
async function invite() {
  if (!detail.value || !invitee.value) return
  await perform(async () => {
    if (dirty.value) await persist()
    apply(
      await memoryBooks.invite(
        detail.value!.book.id,
        detail.value!.book.revision,
        Number(invitee.value),
      ),
    )
    invitee.value = ''
    feedback.value = '邀请已放入圈友的回忆册列表。'
  })
}
async function decide(id: number, accept: boolean) {
  await perform(async () => {
    if (dirty.value) await persist()
    apply(await memoryBooks.decide(detail.value!.book.id, id, detail.value!.book.revision, accept))
    feedback.value = accept ? '已收录到草稿，请重新确认保存或分享。' : '已拒绝这条补充。'
  })
}
async function withdraw(id: number) {
  await perform(async () => {
    apply(await memoryBooks.withdraw(detail.value!.book.id, id))
    feedback.value = '已撤回，这条内容不再收录。'
  })
}
async function removeBook() {
  if (
    !detail.value ||
    !(await confirmation.ask({
      title: '删除这本回忆册？',
      message: '只删除回忆册编排，原始记录和照片仍保留。',
      confirmLabel: '删除回忆册',
      tone: 'danger',
    }))
  )
    return
  await perform(async () => {
    await memoryBooks.remove(detail.value!.book.id, detail.value!.book.revision)
    detail.value = undefined
    editor.value = undefined
    dirty.value = false
    await load()
  })
}
onMounted(async () => {
  await load()
  const id = Number(route.query.book)
  if (alive && Number.isSafeInteger(id) && id > 0) await openBook(id)
})
</script>

<template>
  <main class="memory-workspace" :aria-busy="busy || loading">
    <PageHeader
      eyebrow="把日子，装订成册"
      title="回顾与回忆册"
      description="从真实留下的记录开始，慢慢整理成你想记住的样子。"
    >
      <template #actions>
        <RouterLink to="/data-export" class="button"
          ><Download :size="16" />个人数据导出</RouterLink
        >
      </template>
    </PageHeader>
    <PageSteps
      label="回忆册制作进度"
      :steps="['选择回顾范围', '整理内容', '预览与分享']"
      :current="detail ? (preview || confirmed ? 3 : 2) : 1"
    />
    <div v-if="error" class="memory-feedback memory-error" role="alert">
      {{ error }}<button v-if="!detail" class="button" @click="load">重新加载</button>
    </div>
    <p v-if="feedback" class="memory-feedback" role="status">{{ feedback }}</p>
    <p :aria-busy="loading" v-if="loading" role="status">
      <LoaderCircle class="memory-spin" :size="18" />正在翻开回忆册…
    </p>
    <template v-if="!detail && !loading">
      <section class="memory-start paper-panel">
        <div class="memory-start-mark"><BookOpen :size="32" /></div>
        <div>
          <h2>这一月，这一年，或那一次旅行</h2>
          <p>选好圈子与时间，先生成一份仅自己可见的草稿。文字、照片和顺序，都由你决定。</p>
        </div>
        <button class="button button-primary" :disabled="busy" @click="newOpen = true">
          <Plus :size="16" />新建回忆册
        </button>
      </section>
      <div class="memory-section-title">
        <h2>我的书架</h2>
        <span>{{ books.length }} 本</span>
      </div>
      <p v-if="!books.length" class="memory-empty">书架还是空的。从一段真实的回忆开始吧。</p>
      <div class="memory-shelf">
        <button
          v-for="book in books"
          :key="book.id"
          class="memory-book-card"
          :disabled="busy"
          @click="openBook(book.id)"
        >
          <span class="memory-book-spine"></span
          ><span class="memory-eyebrow">{{
            book.kind === 'TOPIC' ? '专题回忆册' : book.kind === 'YEARLY' ? '年度回顾' : '月度回顾'
          }}</span>
          <BookOpen :size="30" /><strong>{{ book.title }}</strong
          ><span>{{ statusText[book.status] }}</span
          ><small>{{ book.owner ? '我整理的' : book.invited ? '邀请我补充' : '圈友分享的' }}</small>
        </button>
      </div>
    </template>
    <template v-if="detail && editor">
      <div class="memory-toolbar">
        <button class="button" :disabled="busy" @click="back">
          <ArrowLeft :size="16" />返回书架</button
        ><span>{{ statusText[detail.book.status] }}{{ dirty ? ' · 有未保存调整' : '' }}</span
        ><button v-if="detail.canEdit" class="button" :disabled="busy" @click="preview = !preview">
          {{ preview ? '继续编辑' : '预览排版' }}
        </button>
      </div>
      <section
        class="memory-editor paper-panel"
        :class="'memory-theme-' + editor.coverTheme.toLowerCase()"
      >
        <div v-if="cover" class="memory-cover">
          <ResponsiveImage :src="cover.url" alt="回忆册封面" fallback="cover" priority />
        </div>
        <template v-if="detail.canEdit && !preview">
          <label class="memory-field"
            >回忆册标题<input
              v-model="editor.title"
              maxlength="100"
              :disabled="busy"
              @input="markDirty"
          /></label>
          <label class="memory-field"
            >扉页文字<textarea
              v-model="editor.description"
              rows="3"
              maxlength="2000"
              :disabled="busy"
              placeholder="为这些片刻写几句话…"
              @input="markDirty"
            />
          </label>
          <label class="memory-field"
            >封面照片<AppSelect v-model="editor.coverMediaId" :disabled="busy" @change="markDirty">
              <option :value="null">纯色书封</option>
              <option v-for="(photo, index) in editedPhotos" :key="photo.id" :value="photo.id">
                册内照片 {{ index + 1 }}
              </option>
            </AppSelect></label
          >
          <label class="memory-field"
            >封面配色<AppSelect v-model="editor.coverTheme" :disabled="busy" @change="markDirty">
              <option value="FOREST">森林绿</option>
              <option value="PAPER">暖纸色</option>
              <option value="OCEAN">海蓝色</option>
            </AppSelect></label
          >
          <fieldset class="memory-participants">
            <legend>参与人署名</legend>
            <p class="memory-hint">
              选择或填写这本册的参与人，最多 30 位。署名用于封面内页，不会向他们发送消息。
            </p>
            <label v-if="members.length" class="memory-field"
              >从圈友选择<AppSelect
                v-model="participantChoice"
                :disabled="busy"
                @change="addParticipant(participantChoice)"
              >
                <option value="">选择一位参与人</option>
                <option
                  v-for="member in members"
                  :key="member.user.id"
                  :value="member.user.displayName"
                >
                  {{ member.user.displayName }}
                </option>
              </AppSelect></label
            >
            <div class="memory-actions">
              <label class="memory-field"
                >填写参与人<input
                  v-model="participantName"
                  maxlength="40"
                  :disabled="busy"
                  @keydown.enter.prevent="addParticipant(participantName)"
              /></label>
              <button
                class="button"
                :disabled="busy || !participantName.trim() || editor.participants.length >= 30"
                @click="addParticipant(participantName)"
              >
                加入署名
              </button>
            </div>
            <ul v-if="editor.participants.length" class="memory-participant-list">
              <li v-for="(name, index) in editor.participants" :key="name">
                {{ name }}
                <button
                  type="button"
                  :aria-label="'移除参与人' + name"
                  :disabled="busy"
                  @click="removeParticipant(index)"
                >
                  ×
                </button>
              </li>
            </ul>
          </fieldset>
        </template>
        <template v-else
          ><p class="memory-eyebrow">
            {{
              detail.from ? fullDate(detail.from) + ' — ' + fullDate(detail.to) : '那些一起记得的事'
            }}
          </p>
          <h2 class="memory-book-title">{{ editor.title }}</h2>
          <p class="memory-prose">{{ editor.description }}</p>
          <p v-if="editor.participants.length" class="memory-hint">
            一起留下这些片刻的人：{{ editor.participants.join('、') }}
          </p></template
        >
        <p v-if="detail.canSubmit && detail.book.status !== 'SHARED'" class="memory-hint">
          册主正在整理草稿。你可以提交自己在这个圈子里的记录，确认收录后再一起回看。
        </p>
        <article v-for="(entry, index) in editor.entries" :key="entry.id" class="memory-entry">
          <template v-if="detail.canEdit && !preview">
            <div class="memory-entry-actions">
              <strong>第 {{ index + 1 }} 段</strong>
              <div>
                <button
                  class="button"
                  :aria-label="'上移第' + (index + 1) + '段'"
                  :disabled="busy || index === 0"
                  @click="move(index, -1)"
                >
                  <ArrowUp :size="15" /></button
                ><button
                  class="button"
                  :aria-label="'下移第' + (index + 1) + '段'"
                  :disabled="busy || index === editor.entries.length - 1"
                  @click="move(index, 1)"
                >
                  <ArrowDown :size="15" /></button
                ><button
                  class="button"
                  :aria-label="'移除第' + (index + 1) + '段'"
                  :disabled="busy"
                  @click="removeEntry(index)"
                >
                  <Trash2 :size="15" />
                </button>
              </div>
            </div>
            <p v-if="!entryMap.get(entry.id)?.available" class="memory-error">
              来源已变更或不可用，请移除后从最新记录重新添加。
            </p>
            <template v-else>
              <label class="memory-field"
                >章节<input
                  v-model="entry.chapter"
                  maxlength="100"
                  :disabled="busy"
                  @input="markDirty"
              /></label>
              <label class="memory-field"
                >条目标题<input
                  v-model="entry.title"
                  maxlength="100"
                  :disabled="busy"
                  @input="markDirty"
              /></label>
              <label class="memory-field"
                >回忆文字<textarea
                  v-model="entry.body"
                  rows="5"
                  maxlength="10000"
                  :disabled="busy"
                  @input="markDirty"
                />
              </label>
              <p class="memory-hint">
                {{ entryMap.get(entry.id)?.authorName }} ·
                {{ fullDate(entryMap.get(entry.id)?.occurredOn) || '未注明日期' }} · 调整仅影响本册
              </p>
              <div class="memory-photo-grid">
                <button
                  v-for="photo in entryMap.get(entry.id)?.availableImages"
                  :key="photo.id"
                  class="memory-photo-choice"
                  :class="{ selected: entry.mediaIds.includes(photo.id) }"
                  :aria-pressed="entry.mediaIds.includes(photo.id)"
                  aria-label="选择册内照片"
                  :disabled="busy"
                  @click="togglePhoto(index, photo.id)"
                >
                  <ResponsiveImage
                    :src="photo.url"
                    :width="photo.width"
                    :height="photo.height"
                    sizes="160px"
                    alt="记录照片"
                  /><Check v-if="entry.mediaIds.includes(photo.id)" :size="17" />
                </button>
              </div>
              <div v-if="entry.mediaIds.length > 1" class="memory-photo-order">
                <span>照片顺序：</span
                ><button
                  v-for="(id, photoIndex) in entry.mediaIds"
                  :key="id"
                  class="button"
                  :disabled="busy || photoIndex === 0"
                  :aria-label="'将照片' + (photoIndex + 1) + '前移'"
                  @click="movePhoto(entry.mediaIds, photoIndex)"
                >
                  {{ photoIndex + 1 }} ←
                </button>
              </div>
            </template>
          </template>
          <template v-else
            ><p class="memory-eyebrow">{{ entry.chapter }}</p>
            <h3>{{ entry.title || '一段日常' }}</h3>
            <p class="memory-hint">
              {{ entryMap.get(entry.id)?.authorName }} ·
              {{ fullDate(entryMap.get(entry.id)?.occurredOn) || '未注明日期' }}
            </p>
            <p class="memory-prose">{{ entry.body }}</p>
            <div class="memory-preview-photos">
              <ResponsiveImage
                v-for="photo in entryMap.get(entry.id)?.availableImages.filter((image) =>
                  entry.mediaIds.includes(image.id),
                ) ?? []"
                :key="photo.id"
                :src="photo.url"
                alt="回忆册照片"
                loading="lazy"
                fallback="photo"
              /></div
          ></template>
        </article>
        <p v-if="!editor.entries.length && !detail.canSubmit" class="memory-empty">
          这本回忆册还没有条目，先加入一条真实记录。
        </p>
        <button
          v-if="detail.canEdit || detail.canSubmit"
          class="button"
          :disabled="busy"
          @click="openSources"
        >
          <Plus :size="16" />{{ detail.canSubmit ? '提交我的记录' : '从我的记录添加' }}
        </button>
      </section>
      <section v-if="detail.canEdit" class="paper-panel memory-editor" aria-label="确认与保存">
        <h2>整理好了，再确认</h2>
        <p class="memory-hint">
          更新草稿不会分享。每次调整后，正式保存或圈内分享都需要你重新确认。
        </p>
        <label class="memory-check"
          ><input
            v-model="confirmed"
            type="checkbox"
            :disabled="busy || hasUnavailable"
          />我已核对文字、照片和顺序，确认保存当前内容</label
        >
        <div class="memory-actions">
          <button class="button" :disabled="busy || hasUnavailable" @click="saveDraft">
            更新草稿</button
          ><button
            class="button button-primary"
            :disabled="busy || !confirmed || hasUnavailable"
            @click="confirmBook(false)"
          >
            确认并仅自己保存</button
          ><button
            v-if="detail.canShare"
            class="button button-primary"
            :disabled="busy || !confirmed || hasUnavailable"
            @click="confirmBook(true)"
          >
            确认并分享给圈友</button
          ><button class="button" :disabled="busy" @click="removeBook">删除回忆册</button>
        </div>
      </section>
      <MemoryBookOutputPanel
        v-if="detail.book.owner"
        :detail="detail"
        :dirty="dirty"
        :busy="busy"
      />
      <section
        v-if="detail.canEdit && detail.book.circleId"
        class="paper-panel memory-editor"
        aria-label="邀请圈友补充"
      >
        <h2>让圈友补上自己的那一页</h2>
        <p>圈友提交自己的记录，你确认后才收录。邀请不会发送站外消息。</p>
        <div class="memory-actions">
          <label class="memory-field"
            >选择圈友<AppSelect v-model="invitee" :disabled="busy">
              <option value="">请选择</option>
              <option
                v-for="member in eligibleMembers"
                :key="member.user.id"
                :value="String(member.user.id)"
              >
                {{ member.user.displayName }}
              </option>
            </AppSelect></label
          ><button class="button" :disabled="busy || !invitee" @click="invite">邀请补充</button>
        </div>
        <p v-if="detail.invitations.length" class="memory-hint">
          已邀请：{{ detail.invitations.map((i) => i.displayName).join('、') }}
        </p>
      </section>
      <section
        v-if="detail.submissions.length"
        class="paper-panel memory-editor"
        aria-label="补充与审核"
      >
        <h2>{{ detail.book.owner ? '收到的补充' : '我提交的补充' }}</h2>
        <article
          v-for="submission in detail.submissions"
          :key="submission.id"
          class="memory-submission"
        >
          <h3>
            {{
              submission.status === 'WITHDRAWN'
                ? '已撤回的补充'
                : submission.source?.title || '来源已变更或不可用'
            }}
          </h3>
          <p>
            {{ submission.authorName }} ·
            {{
              { PENDING: '等待确认', ACCEPTED: '已收录', REJECTED: '未收录', WITHDRAWN: '已撤回' }[
                submission.status
              ]
            }}
          </p>
          <p class="memory-prose">{{ submission.source?.body }}</p>
          <div class="memory-photo-grid">
            <ResponsiveImage
              v-for="photo in submission.source?.images"
              :key="photo.id"
              :src="photo.url"
              alt="补充照片"
              loading="lazy"
              fallback="photo"
            />
          </div>
          <div class="memory-actions">
            <template v-if="detail.canEdit && submission.status === 'PENDING'"
              ><button
                class="button button-primary"
                :disabled="busy || !submission.available"
                @click="decide(submission.id, true)"
              >
                确认收录</button
              ><button class="button" :disabled="busy" @click="decide(submission.id, false)">
                不收录
              </button></template
            ><button
              v-if="
                submission.authorId === auth.user?.id &&
                ['PENDING', 'ACCEPTED'].includes(submission.status)
              "
              class="button"
              :disabled="busy"
              @click="withdraw(submission.id)"
            >
              撤回我的补充
            </button>
          </div>
        </article>
      </section>
    </template>
    <BaseModal :open="newOpen" title="新建回忆册" :busy="busy" @close="newOpen = false"
      ><form :aria-busy="busy" class="memory-form" @submit.prevent="create">
        <label class="memory-field"
          >回忆册类型
          <AppSelect v-model="kind" :disabled="busy">
            <option v-for="option in kindOptions" :key="option.value" :value="option.value">
              {{ option.label }}
            </option>
          </AppSelect>
        </label>
        <label class="memory-field"
          >来源圈子
          <AppSelect v-model="circle" :disabled="busy">
            <option v-for="option in circleOptions" :key="option.value" :value="option.value">
              {{ option.label }}
            </option>
          </AppSelect>
        </label>
        <label class="memory-field"
          >标题（可选）<input
            v-model="title"
            maxlength="100"
            :disabled="busy"
            placeholder="给这段时光起个名字" /></label
        ><label v-if="kind === 'MONTHLY'" class="memory-field"
          >回顾月份<input
            v-model="month"
            type="month"
            required
            min="0001-01"
            max="9999-12"
            :disabled="busy" /></label
        ><label v-else-if="kind === 'YEARLY'" class="memory-field"
          >回顾年份<input v-model="year" type="number" required min="1" max="9999" :disabled="busy"
        /></label>
        <label v-if="kind === 'TOPIC'" class="memory-check"
          ><input v-model="topicTimeFilter" type="checkbox" :disabled="busy" />限定时间范围</label
        >
        <div v-if="kind === 'TOPIC' && topicTimeFilter" class="memory-date-range">
          <DatePicker
            v-model="from"
            label="开始日期"
            min="1900-01-01"
            max="2100-12-31"
            :disabled="busy"
          /><DatePicker
            v-model="to"
            label="结束日期"
            min="1900-01-01"
            max="2100-12-31"
            :disabled="busy"
          />
        </div>
        <label class="memory-check"
          ><input
            v-model="generate"
            type="checkbox"
            :disabled="busy"
          />按真实记录和照片生成草稿</label
        >
        <p class="memory-hint">
          只摘录本人记录，不推测没有填写的事件或日期。跨圈回顾仅自己可见；同圈回忆册可以邀请圈友补充。
        </p>
        <p v-if="error" role="alert" class="memory-error">{{ error }}</p>
        <button class="button button-primary" :disabled="busy" type="submit">
          <CalendarDays :size="16" />{{ busy ? '正在整理…' : '创建仅自己可见的草稿' }}
        </button>
      </form></BaseModal
    >
    <BaseModal :open="sourcesOpen" title="选择我的真实记录" :busy="busy" @close="closeSources"
      ><form :aria-busy="sourceLoading" class="memory-actions" @submit.prevent="loadSources()">
        <label class="memory-field">搜索记录<input v-model="sourceSearch" maxlength="100" /></label
        ><button class="button" :disabled="sourceLoading">搜索</button>
      </form>
      <p v-if="error" role="alert" class="memory-error">{{ error }}</p>
      <p :aria-busy="sourceLoading" v-if="sourceLoading" role="status">正在读取…</p>
      <p v-if="!sourceLoading && !sources.length">没有找到记录，可以换个关键词。</p>
      <label v-if="detail?.canSubmit" class="memory-check"
        ><input
          v-model="outputAllowed"
          type="checkbox"
          :disabled="busy"
        />允许册主将我本次提交的记录和照片用于本册 PDF、打印页及图片包；我可以撤回提交。</label
      >
      <article v-for="source in sources" :key="source.id" class="memory-source">
        <h3>{{ source.title || '一段日常' }}</h3>
        <small>{{ fullDate(source.occurredOn) || '未注明日期' }}</small>
        <p>{{ source.body.slice(0, 160) }}</p>
        <button
          class="button"
          :disabled="
            busy ||
            detail?.entries.some((e) => e.postId === source.id) ||
            detail?.submissions.some(
              (s) => s.source?.id === source.id && ['PENDING', 'ACCEPTED'].includes(s.status),
            )
          "
          @click="addSource(source)"
        >
          {{ detail?.canSubmit ? '提交供册主确认' : '加入回忆册' }}
        </button>
      </article>
      <button
        v-if="sourceCursor"
        class="button"
        :disabled="sourceLoading"
        @click="loadSources(true)"
      >
        加载更多记录
      </button></BaseModal
    >
  </main>
</template>
