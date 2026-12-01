<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
  ArrowUpRight,
  CalendarDays,
  Image,
  Leaf,
  LockKeyhole,
  PenLine,
  Plus,
} from '@lucide/vue'
import { useRoute } from 'vue-router'
import { prefersReducedMotion } from '../lib/reduced-motion'
import { useAuthStore } from '../stores/auth'
import { useSpaceStore } from '../stores/space'
import { useHomepageStore } from '../stores/homepage'
import { useAccessibilityStore } from '../stores/accessibility'
import { useRecentSearchStore } from '../stores/recent-search'
import { api, errorMessage } from '../lib/api'
import { accessLost } from '../lib/list-loading'
import { useBrowsingMemory } from '../composables/use-browsing-memory'
import ListContinuation from '../components/ListContinuation.vue'
import type { BookmarkFolder, ContentFilters, Post } from '../types'
import ContentSearchFilters from '../components/ContentSearchFilters.vue'
import BookmarkFolders from '../components/BookmarkFolders.vue'
import BookmarkMover from '../components/BookmarkMover.vue'
import PostCard from '../components/PostCard.vue'
import ResponsiveImage from '../components/ResponsiveImage.vue'
import Avatar from '../components/Avatar.vue'
import EmptyState from '../components/EmptyState.vue'
import ListPlaceholder from '../components/ListPlaceholder.vue'
import HomepagePersonalization from '../components/HomepagePersonalization.vue'
import PullToRefresh from '../components/PullToRefresh.vue'
import RecordSort from '../components/RecordSort.vue'
import { restoredRecordSort, type RecordSort as RecordSortMode } from '../lib/record-sorting'
const route = useRoute(),
  auth = useAuthStore(),
  space = useSpaceStore()
const homepage = useHomepageStore()
const accessibility = useAccessibilityStore()
const recentSearch = useRecentSearchStore()
const homePhotoLocation = computed(() => {
  const circle = space.circles.find((item) => item.status !== 'ARCHIVED')
  return circle ? { path: '/circles/' + circle.id, query: { tab: 'photos' } } : { path: '/circles' }
})
function showHomeRecords() {
  const list = document.getElementById('home-record-heading') ?? document.getElementById('home-record-list')
  list?.scrollIntoView({
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    block: 'start',
  })
}
const posts = ref<Post[]>([]),
  loading = ref(false),
  error = ref(''),
  cursor = ref<number>(),
  retryMore = ref(false),
  tab = ref('all')
let serial = 0
let controller: AbortController | undefined
const resultKey = ref('')
let activeFilter = ''
let pendingChanges: Map<number, Post | null> | undefined
const memories = computed(() => route.path === '/memories')
const saved = computed(() => route.path === '/saved')
const filters = ref<ContentFilters>({})
const recordSort = ref<RecordSortMode>('newest')
const sortCursor = ref<string>()
const homepageFilters = computed<ContentFilters>(() => {
  if (saved.value || memories.value) return filters.value
  const preferences = homepage.preferences
  return {
    ...filters.value,
    circleId: filters.value.circleId ?? preferences.circleId ?? undefined,
    kind:
      filters.value.kind ??
      (preferences.kind === 'NOTE' || preferences.kind === 'MEMORY' ? preferences.kind : undefined),
    photosOnly: filters.value.photosOnly || preferences.kind === 'PHOTOS' || undefined,
  }
})
function setSearchFilters(value: ContentFilters) {
  tab.value = 'all'
  if (!saved.value && !memories.value) {
    homepage.setFilter({
      circleId: value.circleId ?? null,
      kind: value.kind ?? (value.photosOnly ? 'PHOTOS' : 'ALL'),
    })
  }
  const { circleId, kind, ...temporary } = value
  filters.value =
    !saved.value && !memories.value
      ? { ...temporary, photosOnly: kind ? value.photosOnly : undefined }
      : value
}
const effectiveFilters = computed<ContentFilters>(() => ({
  ...homepageFilters.value,
  kind: memories.value || tab.value === 'memories' ? 'MEMORY' : tab.value === 'photos' ? undefined : homepageFilters.value.kind,
  photosOnly: tab.value === 'photos' || (tab.value === 'memories' ? !!filters.value.photosOnly : !!homepageFilters.value.photosOnly),
}))
function clearSearchFilters() {
  space.search = ''
  setSearchFilters({})
}
const folder = ref('all'),
  savedSort = ref('savedNewest'),
  folders = ref<BookmarkFolder[]>([])
useBrowsingMemory({
  key: () => 'feed:' + route.path,
  state: () => ({ tab: tab.value, filters: filters.value, folder: folder.value, sort: savedSort.value, recordSort: recordSort.value, search: space.search }),
  apply: state => {
    tab.value = ['all', 'memories', 'photos'].includes(String(state.tab)) ? String(state.tab) : 'all'
    const value = state.filters && typeof state.filters === 'object' ? state.filters as ContentFilters : {}
    filters.value = Object.fromEntries(Object.entries({
      circleId: Number.isSafeInteger(value.circleId) && value.circleId! > 0 ? value.circleId : undefined,
      authorId: Number.isSafeInteger(value.authorId) && value.authorId! > 0 ? value.authorId : undefined,
      kind: value.kind === 'NOTE' || value.kind === 'MEMORY' ? value.kind : undefined,
      fromDate: typeof value.fromDate === 'string' ? value.fromDate.slice(0, 10) : undefined,
      toDate: typeof value.toDate === 'string' ? value.toDate.slice(0, 10) : undefined,
      photosOnly: value.photosOnly === true || undefined,
    }).filter(([, item]) => item !== undefined)) as ContentFilters
    folder.value = typeof state.folder === 'string' && /^(all|\d+)$/.test(state.folder) ? state.folder : 'all'
    savedSort.value = ['savedNewest', 'savedOldest', 'newest', 'oldest'].includes(String(state.sort)) ? String(state.sort) : 'savedNewest'
    recordSort.value = restoredRecordSort(state.recordSort)
    if (typeof state.search === 'string') space.search = state.search.slice(0, 100)
  },
  count: () => posts.value.length, hasMore: () => !!cursor.value || !!sortCursor.value,
  loading: () => loading.value, error: () => error.value, loadMore: () => load(true),
})
const filtered = computed(() => posts.value)
const hasFilters = computed(
  () => !!space.search || Object.values(homepageFilters.value).some(Boolean),
)
const filterKey = computed(() =>
  JSON.stringify([
    route.path,
    space.search,
    tab.value,
    homepageFilters.value,
    saved.value ? folder.value : '',
    saved.value ? savedSort.value : '',
    saved.value ? '' : recordSort.value,
  ]),
)
const emptyTitle = computed(() =>
  hasFilters.value
    ? '没有找到匹配的记录'
    : !saved.value && recordSort.value === 'participated'
      ? '还没有你参与过的共同回忆'
    : saved.value
      ? '还没有收藏的小事'
      : tab.value === 'photos'
        ? '还没有照片记录'
        : memories.value || tab.value === 'memories'
          ? '还没有共同记录'
          : '这一页，还等着你们来写',
)
const emptyText = computed(() =>
  hasFilters.value
    ? '试试其他关键词，或清除搜索看看其他记录。'
    : !saved.value && recordSort.value === 'participated'
      ? '自己发起或补充过的共同回忆会出现在这里，去看看朋友们的故事吧。'
    : saved.value
      ? '遇到喜欢的内容，点一下收藏，就能在这里找到。'
      : tab.value === 'photos'
        ? '分享一张照片，把值得记住的瞬间留下来。'
        : memories.value || tab.value === 'memories'
          ? '发起一段共同回忆，把每个人记得的那一段放在一起。'
          : '照片、一句话、一个旧故事，都可以成为开始。',
)
async function load(more = false) {
  if (more && (loading.value || (!cursor.value && !sortCursor.value) || resultKey.value !== filterKey.value)) return
  if (activeFilter !== filterKey.value) {
    activeFilter = filterKey.value
    cursor.value = undefined
    sortCursor.value = undefined
    more = false
  }
  const id = ++serial
  controller?.abort()
  const request = new AbortController()
  controller = request
  const key = filterKey.value
  const changes = new Map<number, Post | null>()
  pendingChanges = changes
  retryMore.value = more
  loading.value = true
  error.value = ''
  try {
    if (
      filters.value.fromDate &&
      filters.value.toDate &&
      filters.value.fromDate > filters.value.toDate
    )
      throw new Error('开始日期不能晚于结束日期')
    const result = await api.feed({
      ...homepageFilters.value,
      kind:
        memories.value || tab.value === 'memories'
          ? 'MEMORY'
          : tab.value === 'photos'
            ? undefined
            : homepageFilters.value.kind,
      scope: saved.value ? 'saved' : undefined,
      search: space.search || undefined,
      cursor: more ? cursor.value : undefined,
      sortCursor: more ? sortCursor.value : undefined,
      sort: saved.value ? savedSort.value : recordSort.value,
      photosOnly:
        tab.value === 'photos' ||
        (tab.value === 'memories'
          ? !!filters.value.photosOnly
          : !!homepageFilters.value.photosOnly),
      ...(saved.value
        ? {
            folderId: folder.value === 'all' ? undefined : Number(folder.value),
            sort: savedSort.value,
          }
        : {}),
    }, request.signal)
    if (id === serial && !request.signal.aborted) {
      const items = more ? [...posts.value, ...result.items] : result.items
      const merged = new Map(items.map((post) => [post.id, post]))
      // 请求发出后完成的操作比响应快照更新，不能让旧列表恢复已移走或删除的记录。
      for (const [postId, post] of changes) {
        if (!merged.has(postId)) continue
        if (!post || !inSelectedFolder(post)) merged.delete(postId)
        else merged.set(postId, post)
      }
      posts.value = [...merged.values()]
      cursor.value = result.nextCursor ?? undefined
      sortCursor.value = result.nextSortCursor ?? undefined
      resultKey.value = key
      if (!more && space.search.trim()) void recentSearch.remember(space.search)
    }
  } catch (e) {
    if (id === serial && !request.signal.aborted) {
      error.value = errorMessage(e)
      if (accessLost(e)) { posts.value = []; cursor.value = undefined; sortCursor.value = undefined }
    }
  } finally {
    if (id === serial) {
      loading.value = false
      pendingChanges = undefined
    }
  }
}
watch(
  [filterKey, () => space.refreshKey],
  () => {
    void load()
  },
  { immediate: true, flush: 'sync' },
)
onBeforeUnmount(() => {
  serial++
  controller?.abort()
})
function update(post: Post) {
  pendingChanges?.set(post.id, post)
  posts.value = posts.value.map((p) => (p.id === post.id ? post : p))
  if (!inSelectedFolder(post)) posts.value = posts.value.filter((p) => p.id !== post.id)
  if (!saved.value && recordSort.value !== 'newest') void load()
}
watch(() => space.postChange, change => { if (change) update(change.post) })
function inSelectedFolder(post: Post) {
  return (
    !saved.value ||
    (post.bookmarked &&
      (folder.value === 'all' || (post.bookmarkFolderId ?? 0) === Number(folder.value)))
  )
}
function deleted(id: number) {
  pendingChanges?.set(id, null)
  posts.value = posts.value.filter((p) => p.id !== id)
}
</script>
<template>
  <PullToRefresh :refresh="() => load()" :disabled="loading">
  <section
    v-if="route.path === '/' && !space.search && accessibility.preferences.simpleHome"
    class="home-easy-entry paper-panel"
    aria-labelledby="home-easy-heading"
  >
    <p class="home-easy-kicker">欢迎回家</p>
    <h1 id="home-easy-heading">想看看家人的近况吗？</h1>
    <p class="home-easy-description">照片、家人动态，或者记下今天的一件小事。</p>
    <div class="home-easy-actions">
      <RouterLink :to="homePhotoLocation" class="home-easy-action home-easy-photo">
        <span class="home-easy-icon" aria-hidden="true"><Image :size="24" /></span>
        <span class="home-easy-label">看家人照片</span>
        <span class="home-easy-hint"
          >{{
            space.circles.find((item) => item.status !== 'ARCHIVED')?.name ?? '选择一个家人圈子'
          }}的相册</span
        >
      </RouterLink>
      <button type="button" class="home-easy-action home-easy-dynamics" @click="showHomeRecords">
        <span class="home-easy-icon" aria-hidden="true"><Leaf :size="24" /></span>
        <span class="home-easy-label">看家人动态</span>
        <span class="home-easy-hint">看看最近分享了什么</span>
      </button>
      <button
        type="button"
        class="home-easy-action home-easy-compose"
        @click="space.openComposer()"
      >
        <span class="home-easy-icon" aria-hidden="true"><Plus :size="24" /></span>
        <span class="home-easy-label">记下新记录</span>
        <span class="home-easy-hint">写句话或分享照片</span>
      </button>
    </div>
  </section>
  <template v-if="!memories && !saved && !space.search && !accessibility.preferences.simpleHome"
    ><section class="hero home-hero">
      <ResponsiveImage src="/images/mountain.jpg" alt="山间湖泊与安静的小村庄" sizes="(max-width: 767px) 100vw, 900px" priority />
      <div class="hero-label">
        <Leaf :size="13" :stroke-width="1.5" /><span>一些日常，一些我们</span>
      </div>
      <h1>把我们的小事，<br />慢慢记下来。</h1>
    </section>
  </template>
  <header v-else-if="memories || saved || space.search" class="mb-6 pt-2">
    <div class="section-kicker">
      {{ saved ? 'KEEP THE MOMENTS' : memories ? 'OUR SHARED STORIES' : 'FIND A LITTLE MEMORY' }}
    </div>
    <h1 class="page-title mt-3">
      {{ saved ? '想再看一遍的小事' : memories ? '有些回忆，我们一起写' : '找到了哪些回忆？' }}
    </h1>
    <p class="page-description">
      {{
        saved
          ? '收藏的不是内容，是当时让你停下来的一瞬间。'
          : memories
            ? '一件事，不止一个视角。把每个人记得的那一段，放在一起。'
            : '只搜索你有权限看到的记录，不会窥见其他人的圈子。'
      }}
    </p>
    <div v-if="memories" class="memory-entry-actions">
      <button class="button button-primary" @click="space.openComposer('MEMORY')">
        <PenLine :size="14" />发起一段共同回忆
      </button>
      <RouterLink to="/memories/timeline" class="button memory-timeline-link"
        ><CalendarDays :size="16" /><span>按时间回看 · 那年今天</span><ArrowUpRight :size="14"
      /></RouterLink>
    </div>
  </header>
  <section
    v-if="!memories && !saved && !space.search && !accessibility.preferences.simpleHome"
    class="paper-panel quick-composer"
    aria-label="快捷发布"
  >
    <Avatar v-if="auth.user" :user="auth.user" :size="34" />
    <button class="compose-prompt" aria-label="写下今天的故事" @click="space.openComposer()">
      <span class="compose-prompt-copy">今天，想记点什么？</span>
      <span class="compose-prompt-action"><Plus :size="16" aria-hidden="true" />记一下</span>
    </button>
  </section>
  <div
    v-if="route.path === '/' && !space.search && !accessibility.preferences.simpleHome"
    class="home-feed-heading"
  >
    <h2 id="home-record-heading">家人最近的动态</h2>
  </div>
  <BookmarkFolders
    v-if="saved"
    v-model="folder"
    v-model:sort="savedSort"
    @loaded="folders = $event"
    @changed="load()"
  />
  <ContentSearchFilters
    :class="{ 'homepage-search': route.path === '/' && !space.search && !accessibility.preferences.simpleHome }"
    :model-value="effectiveFilters"
    v-model:keyword="space.search"
    :memory-only="memories"
    :scope="saved ? 'saved' : 'all'"
    @update:model-value="setSearchFilters"
  />
  <h2 v-if="route.path === '/' && accessibility.preferences.simpleHome && !space.search" id="home-record-heading" class="home-easy-record-heading">
    家人最近的动态
  </h2>
  <div
    v-if="!accessibility.preferences.simpleHome || memories || saved || space.search"
    class="feed-tabs"
    :class="{ 'home-feed-tabs': route.path === '/' && !space.search }"
  >
    <div class="tabs" v-if="!memories && !saved">
      <button
        class="tab"
        :class="{ selected: tab === 'all' }"
        :aria-pressed="tab === 'all'"
        @click="tab = 'all'"
      >
        全部动态</button
      ><button
        class="tab"
        :class="{ selected: tab === 'memories' }"
        :aria-pressed="tab === 'memories'"
        @click="tab = 'memories'"
      >
        共同记录</button
      ><button
        class="tab"
        :class="{ selected: tab === 'photos' }"
        :aria-pressed="tab === 'photos'"
        @click="tab = 'photos'"
      >
        照片
      </button>
    </div>
    <span v-else class="text-[12px] text-[#607150]">{{
      memories ? '我们一起留下的' : '好好收起来的'
    }}</span>
    <RecordSort v-if="!saved" v-model="recordSort" />
  </div>
  <RecordSort
    v-if="route.path === '/' && accessibility.preferences.simpleHome && !memories && !saved && !space.search"
    v-model="recordSort"
    class="mb-4"
  />
  <div
    id="home-record-list"
    :aria-busy="loading"
    class="stable-record-list"
    :class="{
      'homepage-large': homepage.preferences.density === 'LARGE' && !memories && !saved,
      'feed-empty': !loading && !error && !filtered.length,
      'feed-empty-home': !saved && !memories && !hasFilters && tab === 'all',
    }"
    role="region"
    aria-label="记录列表"
  >
    <p v-if="error" class="error-text mb-5" role="alert">
      {{ error
      }}<button class="underline ml-2" :disabled="loading" @click="load(retryMore)">重试</button>
      <RouterLink to="/feedback" class="underline ml-3 inline-flex items-center min-h-11">反馈这个问题</RouterLink>
    </p>
    <ListPlaceholder v-if="loading && !posts.length" />
    <div v-for="(post, index) in filtered" :key="post.id" class="organized-record">
      <PostCard
        :post="post"
        :priority="index === 0"
        :keyword="space.search"
        @update="update"
        @deleted="deleted"
      /><BookmarkMover
        v-if="saved && post.bookmarked"
        :post="post"
        :folders="folders"
        @update="update"
      />
    </div>
    <EmptyState v-if="!loading && !error && !filtered.length" :title="emptyTitle" :text="emptyText"
      ><button v-if="hasFilters" class="button button-primary mt-3" @click="clearSearchFilters">
        {{ space.search ? '清除搜索' : '清除筛选' }}</button
      ><button
        v-else-if="!saved && recordSort === 'participated'"
        class="button mt-3"
        @click="recordSort = 'newest'"
      >查看全部记录</button><button
        v-else-if="!saved"
        class="button button-primary mt-3"
        @click="space.openComposer(memories || tab === 'memories' ? 'MEMORY' : 'NOTE')"
      >
        <Plus :size="13" />{{
          tab === 'photos'
            ? '分享第一张照片'
            : memories || tab === 'memories'
              ? '发起共同记录'
              : '写下第一件'
        }}
      </button></EmptyState>
    <p :aria-busy="loading" v-if="loading && posts.length" class="field-hint" role="status">正在更新记录，已加载的内容仍可查看…</p>
    <ListContinuation :enabled="!!(cursor || sortCursor) && !error && resultKey === filterKey" :loading="loading && !!posts.length" label="再往前翻翻" @more="load(true)" />
    <p
      v-if="!cursor && posts.length && !loading && !error"
      class="flex items-center justify-center gap-2 text-[11px] text-[#686c5f] mt-8"
    >
      <Leaf :size="13" />暂时翻到这里，新的故事还在发生。
    </p>
  </div>
  <div class="flex justify-center items-center gap-1.5 text-[11px] text-[#6a6e62] mt-6">
    <LockKeyhole :size="10" />在这里，熟悉的人才能看见熟悉的故事。
  </div>
  <details
    v-if="!memories && !saved && auth.user && !auth.contentHidden"
    class="homepage-preferences"
  >
    <summary>首页偏好与常用圈子</summary>
    <HomepagePersonalization class="homepage-preferences-content" />
  </details>
  </PullToRefresh>
</template>
