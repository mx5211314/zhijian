<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import {
  ArrowLeft,
  CalendarDays,
  CalendarHeart,
  ArrowDown,
  ChevronRight,
  Clock3,
  LoaderCircle,
  Plus,
  Search,
  Sprout,
  X,
} from '@lucide/vue'
import { api, errorMessage } from '../lib/api'
import { useBrowsingMemory } from '../composables/use-browsing-memory'
import { memoryYears, occurrenceLabel } from '../lib/memory-timeline'
import { useSpaceStore } from '../stores/space'
import type { Post, MemoryTimelineMode } from '../types'
import FilterSelect from '../components/FilterSelect.vue'
import MemoryTimelineCard from '../components/MemoryTimelineCard.vue'
import '../styles/memory-journey.css'

const space = useSpaceStore()
const mode = ref<MemoryTimelineMode>('timeline'),
  circleId = ref(''),
  year = ref(''),
  search = ref('')
const inputSearch = ref('')
const items = ref<Post[]>([]),
  years = ref<number[]>([]),
  undatedCount = ref(0),
  today = ref('')
const cursor = ref<string>(),
  loading = ref(false),
  error = ref(''),
  retryMore = ref(false)
const chapters = computed(() => memoryYears(items.value))
watch(() => space.postChange, change => {
  if (change) items.value = items.value.map(post => post.id === change.post.id ? change.post : post)
})
const timelineStart = ref<HTMLElement>()
const circleOptions = computed(() => [
  { value: '', label: '我能看的全部回忆', description: '只包含你有权查看的故事' },
  ...(space.circles ?? []).map((circle) => ({ value: String(circle.id), label: circle.name })),
])
const yearOptions = computed(() => [
  { value: '', label: '所有年份' },
  ...years.value.map((value) => ({ value: String(value), label: value + ' 年' })),
])
const circleLabel = computed(
  () => circleOptions.value.find((item) => item.value === circleId.value)?.label ?? '共同回忆',
)
const todayLabel = computed(() =>
  today.value
    ? Number(today.value.slice(5, 7)) + ' 月 ' + Number(today.value.slice(8, 10)) + ' 日'
    : '',
)
const todayStamp = computed(() => (today.value ? today.value.slice(5).replace('-', '.') : '往年'))
const filters = computed(() =>
  JSON.stringify([mode.value, circleId.value, year.value, search.value]),
)
useBrowsingMemory({
  key: () => 'memory-timeline',
  state: () => ({ mode: mode.value, circleId: circleId.value, year: year.value, search: search.value, inputSearch: inputSearch.value }),
  apply: state => {
    mode.value = state.mode === 'on-this-day' || state.mode === 'undated' ? state.mode : 'timeline'
    circleId.value = typeof state.circleId === 'string' && /^\d*$/.test(state.circleId) ? state.circleId : ''
    year.value = typeof state.year === 'string' && /^\d{4}$/.test(state.year) ? state.year : ''
    search.value = typeof state.search === 'string' ? state.search.slice(0, 100) : ''
    inputSearch.value = typeof state.inputSearch === 'string' ? state.inputSearch.slice(0, 100) : search.value
  },
  count: () => items.value.length, hasMore: () => !!cursor.value,
  loading: () => loading.value, error: () => error.value, loadMore: () => load(true),
})
let currentFilter = '',
  currentCatalog = '',
  serial = 0
watch(
  mode,
  () => {
    year.value = ''
  },
  { flush: 'sync' },
)
async function load(more = false) {
  if (currentFilter !== filters.value) {
    currentFilter = filters.value
    items.value = []
    cursor.value = undefined
    const catalog = JSON.stringify([circleId.value, search.value])
    if (currentCatalog !== catalog) {
      currentCatalog = catalog
      years.value = []
      undatedCount.value = 0
    }
    more = false
  }
  const request = ++serial
  retryMore.value = more
  loading.value = true
  error.value = ''
  try {
    const result = await api.memoryTimeline({
      mode: mode.value,
      circleId: circleId.value ? Number(circleId.value) : undefined,
      year: year.value ? Number(year.value) : undefined,
      search: search.value || undefined,
      cursor: more ? cursor.value : undefined,
    })
    if (request !== serial) return
    const combined = more ? [...items.value, ...result.items] : result.items
    items.value = [...new Map(combined.map((item) => [item.id, item])).values()]
    years.value = result.years
    undatedCount.value = result.undatedCount
    today.value = result.today
    cursor.value = result.nextCursor
  } catch (cause) {
    if (request === serial) error.value = errorMessage(cause)
  } finally {
    if (request === serial) loading.value = false
  }
}
watch(
  [filters, () => space.refreshKey],
  () => {
    void load()
  },
  { immediate: true, flush: 'sync' },
)
onBeforeUnmount(() => {
  serial++
})
function applySearch() {
  search.value = inputSearch.value.trim().slice(0, 100)
}
function clearSearch() {
  inputSearch.value = search.value = ''
}
async function selectYear(value: string) {
  year.value = value
  await nextTick()
  timelineStart.value?.scrollIntoView({ block: 'start', behavior: 'auto' })
}
function selectMode(value: MemoryTimelineMode) {
  mode.value = value
}
function resetFilters() {
  circleId.value = year.value = ''
  clearSearch()
}
const emptyTitle = computed(() =>
  search.value
    ? '没有找到这段回忆'
    : mode.value === 'on-this-day'
      ? '那年的今天，还没有记下故事'
      : mode.value === 'undated'
        ? '每段回忆都有自己的日期了'
        : '这段时间，还没有共同回忆',
)
const emptyText = computed(() =>
  search.value
    ? '换个词，或者清除搜索看看其他故事。'
    : mode.value === 'undated'
      ? '没有明确日期的回忆会留在这里，不用急着给它猜一个时间。'
      : mode.value === 'on-this-day'
        ? '这里只回看以前同月同日发生的事情，不把发布时间当发生日期。'
        : '记录一次一起出发的日子，填下事情发生日期，就会出现在时间轴里。',
)
</script>

<template>
  <div class="memory-journey">
    <RouterLink to="/memories" class="text-link min-h-11 memory-back"
      ><ArrowLeft :size="14" />回到共同回忆</RouterLink
    >
    <header class="memory-journey-hero">
      <div class="memory-hero-copy">
        <span class="memory-overline"><span />我们的时光手账</span>
        <h1>把日子，<br />串成故事。</h1>
        <p>有些日子过去很久，想起来还是很近。<br />沿着时间，重新走过那些一起记得的瞬间。</p>
        <button type="button" class="button button-primary" @click="space.openComposer('MEMORY')">
          <Plus :size="15" />记下一个旧故事
        </button>
      </div>
      <div class="memory-hero-calendar" aria-hidden="true">
        <span>时 光 留 页</span><strong>{{ years[0] || '记得' }}</strong
        ><i /><small>把一起走过的日子，珍藏在这里</small>
      </div>
    </header>
    <section class="memory-timeline-tools" aria-label="回忆时间筛选">
      <div class="memory-mode-picker" role="group" aria-label="回忆视图">
        <button
          type="button"
          aria-label="时间轴"
          :class="{ selected: mode === 'timeline' }"
          :aria-pressed="mode === 'timeline'"
          @click="selectMode('timeline')"
        >
          <CalendarDays :size="18" /><span>时间轴<small>沿着年月回看</small></span>
        </button>
        <button
          type="button"
          aria-label="那年今天"
          :class="{ selected: mode === 'on-this-day' }"
          :aria-pressed="mode === 'on-this-day'"
          @click="selectMode('on-this-day')"
        >
          <CalendarHeart :size="18" /><span>那年今天<small>同一天的旧故事</small></span>
        </button>
        <button
          type="button"
          :aria-label="'日期待补' + (undatedCount ? ' ' + undatedCount : '')"
          :class="{ selected: mode === 'undated' }"
          :aria-pressed="mode === 'undated'"
          @click="selectMode('undated')"
        >
          <Clock3 :size="18" /><span>日期待补<small>留住模糊的时间</small></span
          ><span v-if="undatedCount" class="memory-count">{{ undatedCount }}</span>
        </button>
      </div>
      <div class="memory-filter-fields" :class="{ 'memory-undated-fields': mode === 'undated' }">
        <FilterSelect v-model="circleId" label="圈子" :options="circleOptions" />
        <FilterSelect
          v-if="mode !== 'undated'"
          v-model="year"
          label="年份"
          :options="yearOptions"
        />
        <form @submit.prevent="applySearch" class="field memory-search">
          <label for="timeline-search" class="field-label">搜索回忆</label>
          <div>
            <input
              id="timeline-search"
              v-model="inputSearch"
              class="input"
              maxlength="100"
              placeholder="一个地方，或一个故事"
            /><button type="submit" class="icon-button" aria-label="搜索这些回忆">
              <Search :size="17" />
            </button>
          </div>
        </form>
      </div>
    </section>
    <div v-if="search" class="memory-search-feedback">
      <span>搜索“{{ search }}”</span
      ><button type="button" class="text-link min-h-11" @click="clearSearch">
        <X :size="13" />清除搜索
      </button>
    </div>
    <div
      ref="timelineStart"
      class="memory-journey-body"
      :class="{ 'without-years': mode === 'undated' }"
    >
      <nav v-if="mode !== 'undated'" class="memory-year-rail" aria-label="按年份回看">
        <span class="memory-year-label">年份</span>
        <div>
          <button
            type="button"
            :class="{ selected: !year }"
            :aria-current="!year ? 'date' : undefined"
            @click="selectYear('')"
          >
            全部
          </button>
          <button
            v-for="value in years"
            :key="value"
            type="button"
            :class="{ selected: year === String(value) }"
            :aria-current="year === String(value) ? 'date' : undefined"
            :aria-label="'回看 ' + value + ' 年'"
            @click="selectYear(String(value))"
          >
            {{ value }}
          </button>
        </div>
        <ArrowDown :size="14" class="memory-year-arrow" aria-hidden="true" />
      </nav>
      <div class="memory-journey-content">
        <header v-if="mode === 'on-this-day'" class="memory-anniversary">
          <div class="memory-anniversary-stamp">
            <CalendarHeart :size="21" /><strong>{{ todayStamp }}</strong
            ><span>那 年 今 天</span>
          </div>
          <div>
            <span class="memory-overline">同一天，不同的我们</span>
            <h2>原来那时，也留下了故事。</h2>
            <p>今天是 {{ todayLabel }}，回看往年同月同日的回忆。</p>
          </div>
        </header>
        <header v-else class="memory-journey-caption">
          <div>
            <h2>{{ mode === 'undated' ? '记得故事，慢慢想起日期' : '沿着年份，慢慢往回看' }}</h2>
            <p>
              {{
                mode === 'undated'
                  ? '时间还模糊，回忆依然值得留下。'
                  : '这里标记的是事情发生的时间。'
              }}
            </p>
          </div>
          <span v-if="!loading && items.length">已翻开 {{ items.length }} 段</span>
        </header>
        <p class="memory-scope-note">{{ circleLabel }}</p>
        <div v-if="error && !retryMore" class="memory-journey-error" role="alert">
          <p class="error-text">{{ error }}</p>
          <button type="button" class="button" :disabled="loading" @click="load()">
            重新加载回忆
          </button>
        </div>
        <div class="memory-chronology" :class="{ undated: mode === 'undated' }">
          <section
            v-for="chapter in chapters"
            :key="chapter.year"
            class="memory-year-chapter"
            :aria-label="chapter.year === 'undated' ? '日期待补的故事' : chapter.year + ' 年的回忆'"
          >
            <header class="memory-year-heading">
              <span class="memory-axis-node" aria-hidden="true" />
              <h2>
                {{ chapter.year === 'undated' ? '某个时候' : chapter.year
                }}<small v-if="chapter.year !== 'undated'">年</small>
              </h2>
              <span>{{ chapter.count }} 段故事已展开</span>
            </header>
            <section
              v-for="group in chapter.months"
              :key="group.key"
              class="memory-month"
              :aria-label="group.title"
            >
              <h3 v-if="group.key !== 'undated'" class="memory-month-heading">
                <span>{{ Number(group.key.slice(5)) }} 月</span><i aria-hidden="true" /><small
                  >{{ group.items.length }} 段回忆</small
                >
              </h3>
              <div v-for="post in group.items" :key="post.id" class="memory-timeline-entry">
                <div class="memory-occurrence">
                  <time :datetime="post.occurredOn || undefined"
                    ><strong v-if="post.occurredOn">{{ post.occurredOn.slice(8) }}</strong
                    ><span>{{ post.occurredOn ? '日' : occurrenceLabel(post) }}</span></time
                  >
                </div>
                <MemoryTimelineCard :post="post" :priority="post.id === items[0]?.id" :source-date="mode === 'on-this-day' ? today : undefined" />
              </div>
            </section>
          </section>
        </div>
        <div :aria-busy="loading" v-if="loading" class="memory-journey-loading" role="status">
          <LoaderCircle :size="18" class="spinner" />正在翻回那些日子…
        </div>
        <div v-if="!loading && !error && !items.length" class="memory-journey-empty">
          <div class="memory-empty-illustration" aria-hidden="true">
            <span /><CalendarHeart v-if="mode === 'on-this-day'" :size="28" /><Clock3
              v-else-if="mode === 'undated'"
              :size="28"
            /><Sprout v-else :size="28" /><span />
          </div>
          <h3>{{ emptyTitle }}</h3>
          <p>{{ emptyText }}</p>
          <button
            v-if="mode === 'on-this-day'"
            type="button"
            class="button"
            @click="mode = 'timeline'"
          >
            看看全部时间轴<ChevronRight :size="14" />
          </button>
          <button v-else-if="search" type="button" class="button" @click="clearSearch">
            清除搜索
          </button>
          <button v-else-if="year || circleId" type="button" class="button" @click="resetFilters">
            看看全部回忆<ChevronRight :size="14" />
          </button>
          <button
            v-else-if="mode === 'timeline'"
            type="button"
            class="button"
            @click="space.openComposer('MEMORY')"
          >
            <Plus :size="14" />写下时间轴的第一段故事
          </button>
        </div>
        <div v-if="error && retryMore" class="memory-journey-error" role="alert">
          <p class="error-text">{{ error }}</p>
          <button type="button" class="button" :disabled="loading" @click="load(true)">
            重试继续回看
          </button>
        </div>
        <button
          v-if="cursor && !error"
          type="button"
          class="memory-journey-more"
          aria-label="继续回看更早的故事"
          :disabled="loading"
          @click="load(true)"
        >
          <ArrowDown :size="16" />继续回看更早的故事<span>让时间轴再往前一点</span>
        </button>
        <p v-else-if="items.length && !loading && !error" class="memory-journey-end">
          <span />这一段时光，先翻到这里<span />
        </p>
      </div>
    </div>
  </div>
</template>
