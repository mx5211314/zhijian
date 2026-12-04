<script setup lang="ts">
import AppSelect from '../components/AppSelect.vue'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute } from 'vue-router'
import {
  ArrowLeft,
  ArrowRight,
  BookHeart,
  Check,
  ChevronDown,
  LoaderCircle,
  LockKeyhole,
  Music2,
  PenLine,
  Share2,
  Trash2,
} from '@lucide/vue'
import { api, errorMessage } from '../lib/api'
import { useSpaceStore } from '../stores/space'
import { useConfirmationStore } from '../stores/confirmation'
import { shiftDate } from '../lib/calendar-date'
import type {
  Circle,
  CircleMoodJournal,
  JournalMood,
  MoodJournal,
  MoodJournalInput,
  Post,
} from '../types'

const route = useRoute()
const props = defineProps<{ circleId?: number }>()
const space = useSpaceStore()
const confirmation = useConfirmationStore()
const moods: { id: JournalMood; emoji: string; label: string }[] = [
  { id: 'HAPPY', emoji: '☀️', label: '开心' },
  { id: 'CALM', emoji: '🌿', label: '平静' },
  { id: 'GRATEFUL', emoji: '💛', label: '感恩' },
  { id: 'EXCITED', emoji: '✨', label: '期待' },
  { id: 'TIRED', emoji: '🌙', label: '疲惫' },
  { id: 'ANXIOUS', emoji: '🌧️', label: '焦虑' },
  { id: 'SAD', emoji: '💧', label: '难过' },
  { id: 'ANGRY', emoji: '🔥', label: '生气' },
  { id: 'LONELY', emoji: '🍂', label: '孤单' },
  { id: 'CONFUSED', emoji: '🌫️', label: '迷茫' },
]
const now = new Date()
const today = [
  now.getFullYear(),
  String(now.getMonth() + 1).padStart(2, '0'),
  String(now.getDate()).padStart(2, '0'),
].join('-')
const month = ref(today.slice(0, 7))
const entries = ref<MoodJournal[]>([])
const sharedEntries = ref<CircleMoodJournal[]>([])
const stories = ref<Post[]>([])
const error = ref(''),
  loading = ref(false),
  saving = ref(false),
  ready = ref(false),
  storiesError = ref('')
const selectedDate = ref(today),
  selectedMood = ref<JournalMood>('CALM')
const reason = ref(''),
  activity = ref(''),
  song = ref(''),
  book = ref(''),
  storyPostId = ref<number | null>(null)
const editingId = ref<number>(),
  editingRevision = ref(0),
  baseline = ref('')
const dirty = computed(
  () =>
    baseline.value !==
    JSON.stringify([
      selectedDate.value,
      selectedMood.value,
      reason.value,
      activity.value,
      song.value,
      book.value,
      storyPostId.value,
    ]),
)
const busy = computed(() => saving.value || loading.value || !ready.value)
const circleId = computed(
  () => props.circleId ?? Number(route.query.circle || route.params.id || route.params.circleId),
)
const isCircleMode = computed(() => circleId.value > 0)
const title = computed(() => (isCircleMode.value ? '圈友分享的心情' : '心情与生活手记'))
const current = computed(() =>
  entries.value.find((entry) => entry.entryDate === selectedDate.value),
)
const circles = computed(() =>
  [
    ...new Map(
      [...space.circles, ...space.archivedCircles].map((circle) => [circle.id, circle]),
    ).values(),
  ].filter(
    (circle) =>
      circle.status === 'ACTIVE' ||
      current.value?.shares.some((share) => share.circleId === circle.id),
  ),
)
const moodInfo = (mood: JournalMood) => moods.find((item) => item.id === mood)!
let controller: AbortController | undefined
let serial = 0
function resetEditor(date: string) {
  selectedDate.value = date
  const entry = entries.value.find((item) => item.entryDate === date)
  editingId.value = entry?.id
  editingRevision.value = entry?.revision ?? 0
  selectedMood.value = entry?.mood ?? 'CALM'
  reason.value = entry?.reason ?? ''
  activity.value = entry?.activity ?? ''
  song.value = entry?.song ?? ''
  book.value = entry?.book ?? ''
  storyPostId.value = entry?.storyPostId ?? null
  baseline.value = JSON.stringify([
    selectedDate.value,
    selectedMood.value,
    reason.value,
    activity.value,
    song.value,
    book.value,
    storyPostId.value,
  ])
}
async function loadStories(request: number) {
  storiesError.value = ''
  try {
    const result = await api.feed({ scope: 'mine' })
    if (request === serial) stories.value = result.items
  } catch {
    if (request === serial) storiesError.value = '关联记录暂未加载，仍可保存手记或保留原有关联。'
  }
}
async function load(clear = false) {
  if (saving.value) return
  const request = ++serial
  controller?.abort()
  const activeController = new AbortController()
  controller = activeController
  const requestedMonth = month.value
  const requestedCircle = circleId.value
  const circleMode = isCircleMode.value
  ready.value = false
  if (clear) {
    entries.value = []
    sharedEntries.value = []
    stories.value = []
  }
  loading.value = true
  error.value = ''
  try {
    if (circleMode) {
      const result = await api.circleMoodJournals(
        requestedCircle,
        requestedMonth,
        activeController.signal,
      )
      if (request !== serial || activeController.signal.aborted) return
      sharedEntries.value = result
    } else {
      const result = await api.moodJournals(requestedMonth, activeController.signal)
      if (request !== serial || activeController.signal.aborted) return
      entries.value = result
      if (selectedDate.value.slice(0, 7) === requestedMonth) resetEditor(selectedDate.value)
      void loadStories(request)
    }
    ready.value = true
  } catch (cause) {
    if (request === serial && !activeController.signal.aborted) error.value = errorMessage(cause)
  } finally {
    if (request === serial) loading.value = false
  }
}
resetEditor(today)
watch([month, isCircleMode, circleId], () => void load(true), { immediate: true })
async function allowLeave() {
  if (saving.value) return false
  return (
    isCircleMode.value ||
    !dirty.value ||
    confirmation.ask({
      title: '放弃未保存的修改？',
      message: '这篇手记的修改还没有保存，离开后不会保留。',
      confirmLabel: '放弃修改',
      cancelLabel: '继续编辑',
      tone: 'danger',
    })
  )
}
onBeforeRouteLeave(allowLeave)
onBeforeRouteUpdate(allowLeave)
function warnBeforeUnload(event: BeforeUnloadEvent) {
  if (!saving.value && (isCircleMode.value || !dirty.value)) return
  event.preventDefault()
  event.returnValue = ''
}
onMounted(() => window.addEventListener('beforeunload', warnBeforeUnload))
async function retryLoad() {
  if (await allowLeave()) await load()
}
async function moveMonth(delta: number) {
  if (saving.value) return
  if (
    dirty.value &&
    !(await confirmation.ask({
      title: '放弃未保存的修改？',
      message: '这篇手记的修改还没有保存，切换月份后不会保留。',
      confirmLabel: '放弃修改',
      cancelLabel: '继续编辑',
      tone: 'danger',
    }))
  )
    return
  const [year, currentMonth] = month.value.split('-').map(Number)
  const date = new Date(Date.UTC(year, currentMonth - 1 + delta, 1))
  month.value = date.toISOString().slice(0, 7)
  resetEditor(month.value + '-01')
}
function dayEntries(date: string) {
  return isCircleMode.value
    ? sharedEntries.value.filter((entry) => entry.entryDate === date)
    : entries.value.filter((entry) => entry.entryDate === date)
}
const weeks = computed(() => {
  const first = month.value + '-01'
  const offset = (new Date(first + 'T12:00:00Z').getUTCDay() + 6) % 7
  const firstCell = shiftDate(first, -offset)
  return Array.from({ length: 42 }, (_, index) => shiftDate(firstCell, index)).reduce<string[][]>(
    (rows, day, index) => {
      if (index % 7 === 0) rows.push([])
      rows[rows.length - 1]!.push(day)
      return rows
    },
    [],
  )
})
async function save() {
  if (busy.value || isCircleMode.value) return
  saving.value = true
  error.value = ''
  const input: MoodJournalInput = {
    entryDate: selectedDate.value,
    mood: selectedMood.value,
    reason: reason.value,
    activity: activity.value,
    song: song.value,
    book: book.value,
    storyPostId: storyPostId.value,
    revision: editingRevision.value,
  }
  try {
    const saved = editingId.value
      ? await api.editMoodJournal(editingId.value, input)
      : await api.createMoodJournal(input)
    const index = entries.value.findIndex((entry) => entry.id === saved.id)
    if (index < 0)
      entries.value = [...entries.value, saved].sort((a, b) =>
        a.entryDate.localeCompare(b.entryDate),
      )
    else entries.value[index] = saved
    resetEditor(saved.entryDate)
    space.message('今天的心情，已经好好收下了。')
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    saving.value = false
  }
}
async function selectDay(date: string) {
  if (saving.value || date === selectedDate.value) return
  if (
    dirty.value &&
    !(await confirmation.ask({
      title: '放弃未保存的修改？',
      message: '这篇手记的修改还没有保存，切换日期后不会保留。',
      confirmLabel: '放弃修改',
      cancelLabel: '继续编辑',
      tone: 'danger',
    }))
  )
    return
  if (date.slice(0, 7) !== month.value) month.value = date.slice(0, 7)
  resetEditor(date)
}
async function removeEntry(entry: MoodJournal) {
  if (busy.value || isCircleMode.value) return
  if (
    !(await confirmation.ask({
      title: '删除这篇手记？',
      message: '删除后无法恢复。已经分享到圈子的内容也会一并撤回。',
      confirmLabel: '删除手记',
      tone: 'danger',
    }))
  )
    return
  if (busy.value) return
  saving.value = true
  error.value = ''
  try {
    await api.deleteMoodJournal(entry.id)
    entries.value = entries.value.filter((item) => item.id !== entry.id)
    if (editingId.value === entry.id) resetEditor(entry.entryDate)
    space.message('这篇手记已经删除。')
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    saving.value = false
  }
}
async function toggleShare(entry: MoodJournal, circle: Circle) {
  if (busy.value || isCircleMode.value) return
  const prior = entry.shares.find((share) => share.circleId === circle.id)
  if (!prior && circle.status !== 'ACTIVE') return
  saving.value = true
  error.value = ''
  try {
    if (prior) {
      await api.revokeMoodJournalShare(entry.id, circle.id)
      entry.shares = entry.shares.filter((share) => share.circleId !== circle.id)
    } else {
      const share = await api.shareMoodJournal(entry.id, circle.id, {
        includeReason: false,
        includeActivity: false,
        includeSong: false,
        includeBook: false,
      })
      entry.shares = [...entry.shares, share]
    }
    space.message(
      prior ? '已从这个圈子收回分享。' : '已分享已保存的心情；文字和生活记录仍保持私密。',
    )
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    saving.value = false
  }
}
async function changeShareField(
  entry: MoodJournal,
  circle: Circle,
  field: 'includeReason' | 'includeActivity' | 'includeSong' | 'includeBook',
  event: Event,
) {
  const checkbox = event.target as HTMLInputElement
  const checked = checkbox.checked
  const share = entry.shares.find((item) => item.circleId === circle.id)
  if (!share) return
  if (busy.value || isCircleMode.value || circle.status !== 'ACTIVE') {
    checkbox.checked = share[field]
    return
  }
  saving.value = true
  error.value = ''
  try {
    const updated = await api.shareMoodJournal(entry.id, circle.id, { ...share, [field]: checked })
    entry.shares = entry.shares.map((item) => (item.circleId === circle.id ? updated : item))
  } catch (cause) {
    checkbox.checked = share[field]
    error.value = errorMessage(cause)
  } finally {
    saving.value = false
  }
}
onBeforeUnmount(() => {
  serial++
  controller?.abort()
  window.removeEventListener('beforeunload', warnBeforeUnload)
})
</script>

<template>
  <main class="mood-page page-shell">
    <header class="mood-header">
      <RouterLink v-if="isCircleMode" :to="'/circles/' + circleId" class="mood-back"
        ><ArrowLeft :size="16" />返回圈子</RouterLink
      >
      <p class="mood-kicker">
        <LockKeyhole v-if="!isCircleMode" :size="14" />{{
          isCircleMode ? '只展示主人明确分享的内容' : '只属于你 · 可选地分享一份心情'
        }}
      </p>
      <h1>{{ title }}</h1>
      <p>
        {{
          isCircleMode
            ? '朋友愿意分享的这一点心情，会安心地留在这个圈子里。'
            : '不必写得完整，也不必急着给心情下结论。'
        }}
      </p>
    </header>
    <p v-if="error" class="mood-error" role="alert">
      {{ error }}
      <button class="text-link" :disabled="saving || loading" @click="retryLoad">重新加载</button>
    </p>
    <div class="mood-month card">
      <button class="button" aria-label="上个月" :disabled="saving" @click="moveMonth(-1)">
        <ArrowLeft :size="16" />
      </button>
      <h2>{{ Number(month.slice(0, 4)) }}年{{ Number(month.slice(5)) }}月</h2>
      <button class="button" aria-label="下个月" :disabled="saving" @click="moveMonth(1)">
        <ArrowRight :size="16" />
      </button>
    </div>
    <section class="mood-calendar card" aria-label="心情日历">
      <div class="mood-weekdays">
        <span v-for="day in ['一', '二', '三', '四', '五', '六', '日']" :key="day">{{ day }}</span>
      </div>
      <div v-for="week in weeks" :key="week[0]" class="mood-week">
        <button
          v-for="day in week"
          :key="day"
          type="button"
          class="mood-day"
          :class="{
            'is-outside': day.slice(0, 7) !== month,
            'is-today': day === today,
            'is-selected': day === selectedDate,
          }"
          :aria-label="
            day + (dayEntries(day).length ? '，有' + dayEntries(day).length + '篇心情记录' : '')
          "
          :aria-pressed="day === selectedDate"
          :disabled="isCircleMode || saving"
          @click="selectDay(day)"
        >
          <span>{{ Number(day.slice(8)) }}</span
          ><span v-if="dayEntries(day).length" class="mood-markers"
            ><i v-for="(entry, index) in dayEntries(day).slice(0, 3)" :key="index">{{
              moodInfo(entry.mood).emoji
            }}</i
            ><b v-if="dayEntries(day).length > 3">+{{ dayEntries(day).length - 3 }}</b></span
          >
        </button>
      </div>
      <p :aria-busy="loading" role="status" v-if="loading" class="mood-loading">
        <LoaderCircle :size="16" class="spinner" />正在轻轻翻开这一页…
      </p>
    </section>
    <section v-if="!isCircleMode" class="mood-editor card">
      <div class="mood-editor-heading">
        <div>
          <span class="mood-editor-date">{{ selectedDate }}</span>
          <h2>{{ current ? '这一天的心情' : '这一天过得怎么样？' }}</h2>
        </div>
        <button
          v-if="current"
          class="button mood-delete"
          :disabled="busy"
          @click="removeEntry(current)"
        >
          <Trash2 :size="15" />删除
        </button>
      </div>
      <fieldset :disabled="busy" class="mood-fields">
        <legend>挑一个最接近此刻的感觉</legend>
        <div class="mood-choices">
          <button
            v-for="item in moods"
            :key="item.id"
            type="button"
            :aria-pressed="selectedMood === item.id"
            :class="{ selected: selectedMood === item.id }"
            @click="selectedMood = item.id"
          >
            <span>{{ item.emoji }}</span
            >{{ item.label }}
          </button>
        </div>
        <label class="mood-field"
          ><span><PenLine :size="15" />想记下的一点缘由</span
          ><textarea
            v-model="reason"
            maxlength="2000"
            rows="3"
            placeholder="是什么让这一天变成了这个颜色？不想写也没关系。"
          /><small>{{ reason.length }}/2000</small></label
        >
        <div class="mood-life-grid">
          <label class="mood-field"
            ><span>🌱 今天做了什么</span
            ><input
              v-model="activity"
              maxlength="300"
              placeholder="散步、好好吃饭、完成一件小事…" /></label
          ><label class="mood-field"
            ><span><Music2 :size="15" />一首歌</span
            ><input v-model="song" maxlength="200" placeholder="最近陪着你的歌" /></label
          ><label class="mood-field"
            ><span><BookHeart :size="15" />一本书</span
            ><input v-model="book" maxlength="200" placeholder="读到哪一页了？" /></label
          ><label class="mood-field mood-story-field"
            ><span>关联一件自己的小事（可选）</span
            ><AppSelect v-model="storyPostId">
              <option :value="null">暂不关联</option>
              <option
                v-if="storyPostId && !stories.some((story) => story.id === storyPostId)"
                :value="storyPostId"
              >
                {{ current?.storyTitle || '保留原有关联记录' }}
              </option>
              <option v-for="story in stories" :key="story.id" :value="story.id">
                {{ story.title || story.body?.slice(0, 60) || '未命名记录' }}
              </option>
            </AppSelect></label
          >
        </div>
        <p v-if="storiesError" class="mood-share-empty">{{ storiesError }}</p>
        <div v-if="circles.length" class="mood-share-box">
          <span class="mood-share-title"><Share2 :size="15" />这篇心情要不要分享？</span>
          <p>
            分享已保存的手记，默认显示日期、心情和你的名字。文字、活动、歌曲与书名均可单独授权；编辑已授权的内容并保存后，圈友也会看到更新。
          </p>
          <div v-for="circle in circles" :key="circle.id" class="mood-share-row">
            <span>{{ circle.name }}{{ circle.status === 'ARCHIVED' ? '（已归档）' : '' }}</span
            ><button
              type="button"
              class="button"
              :aria-pressed="!!current?.shares.some((share) => share.circleId === circle.id)"
              :disabled="busy || !current"
              @click="current && toggleShare(current, circle)"
            >
              {{
                current?.shares.some((share) => share.circleId === circle.id)
                  ? '已分享 · 收回'
                  : '分享心情'
              }}
            </button>
            <details
              v-if="current?.shares.some((share) => share.circleId === circle.id)"
              class="mood-share-details"
            >
              <summary>分享内容设置 <ChevronDown :size="14" /></summary>
              <fieldset class="mood-share-options" :disabled="busy || circle.status !== 'ACTIVE'">
                <label
                  ><input
                    type="checkbox"
                    :checked="current.shares.find((s) => s.circleId === circle.id)?.includeReason"
                    @change="changeShareField(current, circle, 'includeReason', $event)"
                  />分享文字</label
                ><label
                  ><input
                    type="checkbox"
                    :checked="current.shares.find((s) => s.circleId === circle.id)?.includeActivity"
                    @change="changeShareField(current, circle, 'includeActivity', $event)"
                  />分享活动</label
                ><label
                  ><input
                    type="checkbox"
                    :checked="current.shares.find((s) => s.circleId === circle.id)?.includeSong"
                    @change="changeShareField(current, circle, 'includeSong', $event)"
                  />分享歌曲</label
                ><label
                  ><input
                    type="checkbox"
                    :checked="current.shares.find((s) => s.circleId === circle.id)?.includeBook"
                    @change="changeShareField(current, circle, 'includeBook', $event)"
                  />分享书籍</label
                >
              </fieldset>
            </details>
          </div>
        </div>
        <p v-else class="mood-share-empty">
          独处也很好；如果将来想分享，建立圈子后可以随时回来设置。
        </p>
        <button
          type="button"
          class="button button-primary mood-save"
          :disabled="busy"
          @click="save"
        >
          <LoaderCircle v-if="saving" :size="16" class="spinner" /><Check v-else :size="16" />{{
            current ? '保存修改' : '收好今天'
          }}
        </button>
      </fieldset>
    </section>
    <section v-else class="mood-shared-list">
      <h2>这个月分享的心情</h2>
      <article
        v-for="(entry, index) in sharedEntries"
        :key="entry.authorName + entry.entryDate + index"
        class="mood-shared-entry card"
      >
        <div>
          <span class="mood-shared-emoji">{{ moodInfo(entry.mood).emoji }}</span>
          <div>
            <strong>{{ entry.authorName }}</strong
            ><time>{{ entry.entryDate }}</time>
          </div>
          <span class="mood-shared-label">{{ moodInfo(entry.mood).label }}</span>
        </div>
        <p v-if="entry.reason">{{ entry.reason }}</p>
        <ul>
          <li v-if="entry.activity">🌱 {{ entry.activity }}</li>
          <li v-if="entry.song">♪ {{ entry.song }}</li>
          <li v-if="entry.book">▤ {{ entry.book }}</li>
        </ul>
      </article>
      <p v-if="!loading && !sharedEntries.length" class="mood-empty">
        这个月还没有朋友分享心情。愿意分享时，它会自然地出现在这里。
      </p>
    </section>
    <section v-if="!isCircleMode && entries.length" class="mood-history">
      <h2>这个月，留给自己的话</h2>
      <button
        v-for="entry in [...entries].reverse()"
        :key="entry.id"
        class="mood-history-row card"
        :disabled="saving"
        @click="selectDay(entry.entryDate)"
      >
        <span>{{ moodInfo(entry.mood).emoji }}</span
        ><time>{{ entry.entryDate }}</time
        ><strong>{{ moodInfo(entry.mood).label }}</strong
        ><span>{{ entry.reason || entry.activity || '轻轻记下了这一天' }}</span
        ><ArrowRight :size="15" />
      </button>
    </section>
    <p v-if="!isCircleMode" class="mood-privacy-note">
      <LockKeyhole :size="15" />每篇手记默认仅你可见；只分享你亲自挑选的圈子和字段。
    </p>
  </main>
</template>
