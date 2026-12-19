<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { ChevronUp, Search, SlidersHorizontal, X } from '@lucide/vue'
import { api, errorMessage } from '../lib/api'
import type { ContentFilters } from '../types'
import { useSpaceStore } from '../stores/space'
import { useRecentSearchStore } from '../stores/recent-search'
import { useSearchInput } from '../composables/use-search-input'
import DatePicker from './DatePicker.vue'
import FilterSelect from './FilterSelect.vue'
const props = defineProps<{ modelValue: ContentFilters; keyword: string; memoryOnly?: boolean; scope?: 'saved' | 'all' }>()
const emit = defineEmits<{
  'update:modelValue': [value: ContentFilters]
  'update:keyword': [value: string]
}>()
const space = useSpaceStore()
const history = useRecentSearchStore()
const searchInput = ref<HTMLInputElement>()
const historyOpen = ref(false)
const filterId = useId()
const filterToggle = ref<HTMLButtonElement>()
async function collapseFilters() {
  opened.value = false
  await nextTick()
  const trigger = filterToggle.value
  trigger?.focus({ preventScroll: true })
  const box = trigger?.getBoundingClientRect()
  const headerBottom = document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0
  if (box && (box.top < Math.max(0, headerBottom) || box.bottom > innerHeight - 80))
    trigger?.scrollIntoView({ block: 'center', behavior: 'instant' })
}
function leaveSearch(event: FocusEvent) {
  if (event.relatedTarget instanceof Node && (event.currentTarget as HTMLElement).contains(event.relatedTarget)) return
  historyOpen.value = false
}
function closeHistory() {
  searchInput.value?.focus({ preventScroll: true })
  historyOpen.value = false
}
function searchFocused() {
  historyOpen.value = true
  void history.load()
}
function searchKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.defaultPrevented) return
  if (!historyOpen.value && !opened.value) return
  event.preventDefault()
  event.stopPropagation()
  if (historyOpen.value) closeHistory()
  else void collapseFilters()
}
function chooseRecent(word: string) {
  // 关键词会重新排序；先把焦点交回输入框，避免旧按钮移动时误收起列表。
  searchInput.value?.focus({ preventScroll: true })
  choose(word)
}
function forgetRecent(word?: string) {
  searchInput.value?.focus({ preventScroll: true })
  void history.forget(word)
}
function clearSearchKeyword() {
  choose('')
  searchInput.value?.focus({ preventScroll: true })
}
onMounted(() => { void history.load() })
const { text, input, submit, choose, compositionStart, compositionEnd } = useSearchInput(
  () => props.keyword, value => { if (value !== props.keyword) emit('update:keyword', value) },
)
const opened = ref(false),
  error = ref('')
const authors = ref<{ id: number; displayName: string }[]>([])
const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date())
let serial = 0
const retryKey = ref(0)
const circles = computed(() => [...(space.circles ?? []), ...(space.archivedCircles ?? [])])
const circleOptions = computed(() => [
  { value: '', label: '全部圈子与私密空间' },
  ...circles.value.map((circle) => ({ value: String(circle.id), label: circle.name })),
])
const authorOptions = computed(() => [
  { value: '', label: '全部作者' },
  ...authors.value.map((author) => ({ value: String(author.id), label: author.displayName })),
])
const selectedRecent = computed(() => props.keyword.trim())
const scopeSummary = computed(() => props.modelValue.circleId
  ? circleOptions.value.find(item => item.value === String(props.modelValue.circleId))?.label ?? '指定圈子'
  : props.scope === 'saved' ? '搜索我的收藏' : '搜索我的记录与圈子')
const searchScope = computed(() => {
  const circle = props.modelValue.circleId
    ? circleOptions.value.find(item => item.value === String(props.modelValue.circleId))?.label ?? '指定圈子'
    : '有权查看的全部圈子与本人私密记录'
  return [props.scope === 'saved' ? '本人收藏' : '', circle,
    props.memoryOnly || props.modelValue.kind === 'MEMORY' ? '共同回忆' : props.modelValue.kind === 'NOTE' ? '日常' : '',
    props.modelValue.photosOnly ? '有照片' : '', props.modelValue.participated ? '我参与过的共同回忆' : '', '标题和正文、日期、地点'].filter(Boolean).join(' · ')
})
const activeConditions = computed(() => {
  const filters = props.modelValue
  const conditions: { key: string; label: string }[] = []
  if (props.keyword.trim()) conditions.push({ key: 'keyword', label: '关键词：' + props.keyword.trim() })
  if (filters.circleId) conditions.push({ key: 'circleId', label: circleOptions.value.find((item) => item.value === String(filters.circleId))?.label ?? '指定圈子' })
  if (filters.authorId) conditions.push({ key: 'authorId', label: authorOptions.value.find((item) => item.value === String(filters.authorId))?.label ?? '指定作者' })
  if (filters.fromDate) conditions.push({ key: 'fromDate', label: '开始：' + filters.fromDate })
  if (filters.toDate) conditions.push({ key: 'toDate', label: '结束：' + filters.toDate })
  if (filters.kind && !props.memoryOnly) conditions.push({ key: 'kind', label: filters.kind === 'MEMORY' ? '共同回忆' : '日常' })
  if (filters.photosOnly) conditions.push({ key: 'photosOnly', label: '有照片' })
  if (filters.participated) conditions.push({ key: 'participated', label: '我参与过的共同回忆' })
  return conditions
})
const activeCount = computed(() => activeConditions.value.length)
watch([opened, () => props.modelValue.circleId, () => space.refreshKey, retryKey], async () => {
  const request = ++serial
  if (!opened.value) return
  authors.value = []
  error.value = ''
  try {
    const data = await api.postAuthors(props.modelValue.circleId)
    if (request === serial) {
      authors.value = data
      error.value = ''
    }
  } catch (cause) {
    if (request === serial) error.value = errorMessage(cause)
  }
})
onBeforeUnmount(() => {
  serial++
})
function set(key: keyof ContentFilters, value: string | boolean) {
  const next = { ...props.modelValue }
  if (value === '' || value === false) delete next[key]
  else if (key === 'circleId' || key === 'authorId') next[key] = Number(value)
  else Object.assign(next, { [key]: value })
  if (key === 'circleId') delete next.authorId
  emit('update:modelValue', next)
}
function clearCondition(key: string) {
  if (key === 'keyword') { choose(''); return }
  if (key === 'circleId' || key === 'authorId' || key === 'fromDate' || key === 'toDate' || key === 'kind' || key === 'photosOnly' || key === 'participated') {
    const next = { ...props.modelValue }
    delete next[key]
    emit('update:modelValue', next)
  }
}
</script>
<template>
  <section class="content-search paper-panel" aria-label="记录搜索与筛选"
    @focusout="leaveSearch" @keydown="searchKeydown">
    <form
      class="content-search-row"
      role="search"
      @submit.prevent="submit"
    >
      <div class="content-search-input"
        ><Search :size="16" aria-hidden="true" /><input
          ref="searchInput"
          :value="text"
          @input="input"
          @compositionstart="compositionStart"
          @compositionend="compositionEnd"
          @focus="searchFocused"
          type="search"
          autocomplete="off"
          maxlength="100"
          aria-label="搜索有权限查看的记录"
          aria-keyshortcuts="Control+k Meta+k"
          placeholder="搜索记录"
      /><button
          v-if="text"
          type="button"
          class="content-search-clear"
          aria-label="清除搜索"
          @click="clearSearchKeyword"
        ><X :size="15" aria-hidden="true" /></button
      ></div>
      <button type="submit" class="button content-search-submit">搜索</button>
    </form>
    <div class="content-search-toolbar">
      <details v-if="opened || activeCount || memoryOnly || scope === 'saved'" class="content-search-scope">
        <summary>{{ scopeSummary }}<span class="sr-only">，查看搜索范围</span></summary>
        <p><span>搜索范围：</span>{{ searchScope }}</p>
      </details>
      <button
        ref="filterToggle"
        type="button"
        class="button content-filter-toggle"
        :aria-expanded="opened"
        :aria-controls="filterId"
        :aria-label="(opened ? '收起筛选' : '筛选') + (activeCount ? '，' + activeCount + ' 项条件已生效' : '')"
        @click="opened = !opened"
      >
        <SlidersHorizontal :size="14" />{{ opened ? '收起筛选' : '筛选' }}{{ activeCount ? ' · ' + activeCount : '' }}
      </button>
    </div>
    <div v-if="historyOpen && history.keywords.length" class="content-search-recent" aria-label="最近搜索，仅本人可见">
      <div class="content-search-recent-heading"><span>最近搜索 · 仅本人可见</span>
        <button type="button" class="text-link" @click="closeHistory">收起</button>
        <button type="button" class="text-link" :disabled="history.busy" @click="forgetRecent()">清空最近搜索</button>
      </div>
      <ul class="content-search-recent-list">
        <li v-for="word in history.keywords" :key="word">
          <button type="button" :class="{ selected: selectedRecent === word }" :aria-label="'搜索：' + word" :aria-pressed="selectedRecent === word" @click="chooseRecent(word)">{{ word }}</button>
          <button type="button" :aria-label="'删除最近搜索：' + word" :disabled="history.busy" @click="forgetRecent(word)"><X :size="13" aria-hidden="true" /></button>
        </li>
      </ul>
    </div>
    <p v-if="history.error" class="field-hint" role="status">最近搜索未更新：{{ history.error }} <button type="button" class="text-link" :disabled="history.busy" @click="history.retryFailed()">重试最近搜索</button></p>
    <div v-if="activeConditions.length" class="content-search-active" aria-live="polite">
      <span class="content-search-active-heading">当前条件</span>
      <div class="content-search-active-list">
        <span v-for="condition in activeConditions" :key="condition.key" class="content-search-chip">
          {{ condition.label }}
          <button type="button" :aria-label="'清除条件：' + condition.label" @click="clearCondition(condition.key)"><X :size="13" aria-hidden="true" /></button>
        </span>
      </div>
      <button type="button" class="text-link content-search-clear-all" @click="choose(''); emit('update:modelValue', {})">全部清除</button>
    </div>
    <div v-if="opened" :id="filterId" class="content-filter-fields">
      <FilterSelect
        :model-value="String(modelValue.circleId ?? '')"
        label="按圈子筛选"
        :options="circleOptions"
        @update:model-value="set('circleId', $event)"
      />
      <FilterSelect
        :model-value="String(modelValue.authorId ?? '')"
        label="按作者筛选"
        :options="authorOptions"
        @update:model-value="set('authorId', $event)"
      />
      <div class="date-filter-control">
        <DatePicker :model-value="modelValue.fromDate ?? ''" label="发布开始日期" min="1900-01-01" :max="today" @update:model-value="set('fromDate', $event)" />
        <button v-if="modelValue.fromDate" type="button" class="date-filter-clear" aria-label="清除发布开始日期" @click="set('fromDate', '')"><X :size="15" aria-hidden="true" /></button>
      </div>
      <div class="date-filter-control">
        <DatePicker :model-value="modelValue.toDate ?? ''" label="发布结束日期" min="1900-01-01" :max="today" @update:model-value="set('toDate', $event)" />
        <button v-if="modelValue.toDate" type="button" class="date-filter-clear" aria-label="清除发布结束日期" @click="set('toDate', '')"><X :size="15" aria-hidden="true" /></button>
      </div>
      <FilterSelect
        v-if="!memoryOnly"
        :model-value="modelValue.kind ?? ''"
        label="按内容类型筛选"
        :options="[
          { value: '', label: '全部类型' },
          { value: 'NOTE', label: '日常' },
          { value: 'MEMORY', label: '共同回忆' },
        ]"
        @update:model-value="set('kind', $event)"
      />
      <fieldset class="content-quick-filters">
        <legend>快捷筛选</legend>
        <label class="content-photo-filter"><input type="checkbox" :checked="modelValue.photosOnly" @change="set('photosOnly', ($event.target as HTMLInputElement).checked)" />只看有照片的内容</label>
        <label v-if="!memoryOnly" class="content-photo-filter"><input type="checkbox" :checked="modelValue.kind === 'MEMORY'" @change="set('kind', ($event.target as HTMLInputElement).checked ? 'MEMORY' : '')" />只看共同回忆</label>
        <label v-if="scope !== 'saved'" class="content-photo-filter"><input type="checkbox" :checked="modelValue.participated" @change="set('participated', ($event.target as HTMLInputElement).checked)" />我参与过的共同回忆</label>
      </fieldset>
      <p class="field-hint content-filter-note">选择后即时生效，收起不会清除条件；日期按北京时间的发布时间筛选。</p>
      <p v-if="error" class="error-text content-filter-note" role="alert">{{ error }} <button type="button" class="text-link" @click="retryKey++">重试加载作者</button></p>
      <div class="content-filter-footer"><button type="button" class="button" @click="collapseFilters"><ChevronUp :size="15" aria-hidden="true" />收起筛选</button></div>
    </div>
  </section>
</template>

<style scoped>
#app .content-search-scope > summary { min-height: 44px; padding-block: 6px; }
.content-filter-footer { grid-column: 1 / -1; display: flex; justify-content: flex-end; padding-top: 12px; border-top: 1px solid var(--visual-line); }
.content-filter-footer .button { min-height: 44px; }
</style>
