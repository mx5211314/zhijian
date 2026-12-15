<script setup lang="ts">
import AppSelect from './AppSelect.vue'
import { computed, onBeforeUnmount, ref, useId, watch } from 'vue'
import { isAxiosError } from 'axios'
import { Expand, LoaderCircle, LockKeyhole, Search, X } from '@lucide/vue'
import EmptyState from './EmptyState.vue'
import PullToRefresh from './PullToRefresh.vue'
import ListContinuation from './ListContinuation.vue'
import { afterListPaint } from '../lib/list-loading'
import ResponsiveImage from './ResponsiveImage.vue'
import { api, errorMessage } from '../lib/api'
import { photoStoryTitle } from '../lib/photos'
import { beijingInput } from '../lib/activity-time'
import { fullDate } from '../lib/format'
import { photoPeople, personValue, type PhotoPerson } from '../lib/photo-people'
import { useSpaceStore } from '../stores/space'
import { useBrowsingMemory } from '../composables/use-browsing-memory'
import type { CirclePhoto } from '../types'

const props = defineProps<{ circleId: number }>()
const photoStatus = useId()
const space = useSpaceStore()
const photos = ref<CirclePhoto[]>([])
const cursor = ref<string>()
const loading = ref(false)
const error = ref('')
const retryMore = ref(false)
const people = ref<PhotoPerson[]>([])
const selectedPerson = ref('')
const pendingMine = ref(false)
const peopleError = ref('')
let peopleRequest: AbortController | undefined
let peopleDelay: AbortController | undefined
const period = ref<'all' | 'month' | 'undated'>('all'),
  month = ref(beijingInput(Date.now()).slice(0, 7)),
  search = ref(''),
  inputSearch = ref('')
const filters = computed(() => ({
  month:
    period.value === 'undated' ? 'undated' : period.value === 'month' ? month.value : undefined,
  search: search.value || undefined,
}))
const filtered = computed(
  () => period.value !== 'all' || !!search.value || !!selectedPerson.value || pendingMine.value,
)
const personFilter = computed(() => {
  if (selectedPerson.value.startsWith('user:'))
    return { userId: Number(selectedPerson.value.slice(5)) }
  if (selectedPerson.value.startsWith('name:')) return { name: selectedPerson.value.slice(5) }
  return {}
})
let active: AbortController | undefined
let activeCircle = props.circleId
const resultKey = ref('')
const filterKey = computed(() => JSON.stringify([props.circleId, filters.value, selectedPerson.value, pendingMine.value]))
useBrowsingMemory({
  key: () => 'album:' + props.circleId,
  state: () => ({ period: period.value, month: month.value, search: search.value, inputSearch: inputSearch.value, person: selectedPerson.value, pending: pendingMine.value }),
  apply: state => {
    period.value = state.period === 'month' || state.period === 'undated' ? state.period : 'all'
    month.value = typeof state.month === 'string' && /^\d{4}-\d{2}$/.test(state.month) ? state.month : beijingInput(Date.now()).slice(0, 7)
    search.value = typeof state.search === 'string' ? state.search.slice(0, 100) : ''
    inputSearch.value = typeof state.inputSearch === 'string' ? state.inputSearch.slice(0, 100) : search.value
    selectedPerson.value = typeof state.person === 'string' && /^(user:|name:)/.test(state.person) ? state.person.slice(0, 150) : ''
    pendingMine.value = state.pending === true
  },
  count: () => photos.value.length, hasMore: () => !!cursor.value, selector: '[data-photo-id]',
  loading: () => loading.value, error: () => error.value, loadMore: () => load(true),
})

async function load(more = false) {
  if (more && (loading.value || !cursor.value || resultKey.value !== filterKey.value)) return
  active?.abort()
  const controller = new AbortController()
  active = controller
  if (!more) {
    if (space.photoViewer?.items.some((item) => photos.value.some((photo) => photo.id === item.id)))
      space.photoViewer = undefined
    cursor.value = undefined
    if (activeCircle !== props.circleId) photos.value = []
    activeCircle = props.circleId
  }
  error.value = ''
  retryMore.value = false
  if (period.value === 'month' && !month.value) {
    error.value = '请选择事情发生的月份。'
    loading.value = false
    return
  }
  loading.value = true
  try {
    const page =
      selectedPerson.value || pendingMine.value
        ? await photoPeople.photos(
            props.circleId,
            { ...filters.value, ...personFilter.value, pendingMine: pendingMine.value },
            more ? cursor.value : undefined,
            controller.signal,
          )
        : await api.circlePhotos(
            props.circleId,
            more ? cursor.value : undefined,
            controller.signal,
            filters.value,
          )
    if (controller.signal.aborted) return
    const merged = more ? [...photos.value, ...page.items] : page.items
    photos.value = [...new Map(merged.map((photo) => [photo.id, photo])).values()]
    cursor.value = page.nextCursor
    resultKey.value = filterKey.value
  } catch (e) {
    if (controller.signal.aborted) return
    const noAccess = isAxiosError(e) && [401, 403, 404].includes(e.response?.status ?? 0)
    retryMore.value = more && !noAccess
    if (noAccess) {
      photos.value = []
      cursor.value = undefined
      peopleRequest?.abort()
      people.value = []
    }
    error.value = errorMessage(e)
  } finally {
    if (!controller.signal.aborted) loading.value = false
  }
}

function searchStories() {
  search.value = inputSearch.value.trim()
}
function clearFilters() {
  period.value = 'all'
  inputSearch.value = search.value = ''
  selectedPerson.value = ''
  pendingMine.value = false
}
async function loadPeople() {
  peopleRequest?.abort()
  const controller = new AbortController()
  peopleRequest = controller
  const circleId = props.circleId
  peopleError.value = ''
  try {
    const result = await photoPeople.people(circleId, controller.signal)
    if (!controller.signal.aborted && circleId === props.circleId) people.value = result
  } catch (cause) {
    if (!controller.signal.aborted) {
      people.value = []
      peopleError.value = errorMessage(cause)
    }
  }
}
watch(
  () => props.circleId,
  () => {
    peopleRequest?.abort()
    people.value = []
    peopleDelay?.abort()
    peopleDelay = new AbortController()
    const delaySignal = peopleDelay.signal
    const circleId = props.circleId
    void afterListPaint(delaySignal).then(() => { if (!delaySignal.aborted && circleId === props.circleId) void loadPeople() })
  },
  { immediate: true },
)
watch(
  () => space.photoViewer,
  (viewer, previous) => {
    if (!viewer && previous) {
      void loadPeople()
      if (selectedPerson.value || pendingMine.value) void load()
    }
  },
)
watch(
  [() => props.circleId, () => space.refreshKey, filters, selectedPerson, pendingMine],
  () => void load(),
  {
    immediate: true,
  },
)
onBeforeUnmount(() => {
  active?.abort()
  peopleRequest?.abort()
  peopleDelay?.abort()
})
</script>

<template>
  <PullToRefresh :refresh="() => load()" :disabled="loading">
  <section aria-labelledby="circle-album-title" class="circle-album mt-2">
    <div class="section-heading flex-wrap gap-y-2">
      <h2 id="circle-album-title">圈子相册</h2>
      <span class="field-hint flex items-center gap-1.5"><LockKeyhole :size="12" />仅圈内可见</span>
    </div>
    <p class="field-hint mb-4">主记录和朋友补充的照片都在这里，点开可以回到对应故事。</p>
    <div class="album-filters" role="group" aria-label="筛选圈子照片">
      <div class="album-period">
        <label class="field"
          ><span class="field-label">事情发生时间</span>
          <AppSelect v-model="period" class="input" aria-label="相册时间范围">
            <option value="all">全部时间</option>
            <option value="month">按月份</option>
            <option value="undated">日期待补</option>
          </AppSelect>
        </label>
        <label v-if="period === 'month'" class="field"
          ><span class="field-label">选择月份</span>
          <input
            v-model="month"
            type="month"
            class="input"
            aria-label="事情发生月份"
            min="1000-01"
            max="9998-12"
            required
          />
        </label>
      </div>
      <form class="album-search" @submit.prevent="searchStories">
        <label class="field"
          ><span class="field-label">找一段故事</span>
          <input
            v-model="inputSearch"
            class="input"
            type="search"
            maxlength="100"
            placeholder="搜索故事标题"
            aria-label="搜索相册故事"
            @input="!inputSearch && searchStories()"
          />
        </label>
        <button class="button" type="submit" aria-label="查找故事照片">
          <Search :size="16" />
        </button>
      </form>
    </div>
    <div class="album-people-filters">
      <label class="field"
        ><span class="field-label">照片里有谁</span
        ><AppSelect v-model="selectedPerson" class="input" aria-label="按照片人物筛选">
          <option value="">全部人物</option>
          <option v-for="person in people" :key="personValue(person)" :value="personValue(person)">
            {{ person.name }}{{ person.userId ? ' · 圈友' : ' · 自填称呼' }}
          </option>
        </AppSelect></label
      >
      <label class="album-pending-toggle"
        ><input v-model="pendingMine" type="checkbox" />待我确认的人物标记</label
      >
    </div>
    <div v-if="peopleError" class="field-hint mt-2" role="status">
      人物选项暂时无法读取。<button class="text-link" type="button" @click="loadPeople">
        重试人物选项
      </button>
    </div>
    <div class="album-filter-note">
      <p>按故事发生的日期筛选，未填日期的照片可在「日期待补」中找到。</p>
      <button v-if="filtered" type="button" class="text-link" @click="clearFilters">
        <X :size="13" />清除筛选
      </button>
    </div>
    <ul v-if="photos.length" class="grid grid-cols-2 sm:grid-cols-3 gap-3" aria-label="圈内照片">
      <li v-for="(photo, index) in photos" :key="photo.id" class="min-w-0">
        <button
          type="button"
          class="album-photo paper-panel"
          :data-photo-id="photo.id"
          :aria-describedby="photoStatus + '-' + photo.id"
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
          <span class="relative block aspect-square bg-[var(--theme-surface-soft)]">
            <ResponsiveImage
              :src="photo.url"
              :width="photo.width"
              :height="photo.height"
              :priority="index === 0"
              :status-id="photoStatus + '-' + photo.id"
              alt=""
              class="size-full object-cover"
              fallback="photo"
              retry-on-parent
            />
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
            <span class="field-hint block mt-0.5">{{
              photo.occurredOn ? fullDate(photo.occurredOn) : '日期待补'
            }}</span>
          </span>
        </button>
      </li>
    </ul>
    <p v-if="error" class="error-text" role="alert">{{ error }}</p>
    <button
      v-if="error"
      class="button mt-3"
      type="button"
      :disabled="loading"
      @click="load(retryMore)"
    >
      {{ retryMore ? '重试加载更多' : '重新加载相册' }}
    </button>
    <div v-if="loading" class="loading" role="status" aria-label="正在翻看照片">
      <LoaderCircle :size="18" class="spinner" aria-hidden="true" />正在翻看照片…
    </div>
    <EmptyState
      v-else-if="!error && !photos.length"
      :title="filtered ? '没有找到符合条件的照片' : '相册里还没有照片'"
      :text="
        filtered
          ? '换一位人物、月份或故事关键词，或者清除筛选查看全部照片。'
          : '发布图文记录，或在共同回忆里补一张照片，它就会出现在这里。'
      "
    />
    <div v-if="photos.length" class="flex items-center justify-between gap-2 mt-4">
      <span class="field-hint" aria-live="polite">已加载 {{ photos.length }} 张照片</span>
    </div>
    <ListContinuation :enabled="!!cursor && !error && resultKey === filterKey" :loading="loading && !!photos.length" label="加载更多照片" @more="load(true)" />
  </section>
  </PullToRefresh>
</template>

<style scoped>
.album-people-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 12px 18px;
  align-items: end;
  margin-top: 12px;
}
.album-people-filters .field {
  flex: 1;
  min-width: min(100%, 180px);
}
.album-pending-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  color: var(--theme-ink);
  font-size: 13px;
  cursor: pointer;
}
.album-pending-toggle input {
  accent-color: var(--theme-focus);
  width: 18px;
  height: 18px;
}
</style>
