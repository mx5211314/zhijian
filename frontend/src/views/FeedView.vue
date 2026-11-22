<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
  ArrowDown,
  ArrowDownWideNarrow,
  ArrowUpRight,
  ImagePlus,
  Leaf,
  Link2,
  LoaderCircle,
  LockKeyhole,
  PenLine,
  Plus,
  Users,
} from '@lucide/vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { useSpaceStore } from '../stores/space'
import { api, errorMessage } from '../lib/api'
import type { Post } from '../types'
import PostCard from '../components/PostCard.vue'
import Avatar from '../components/Avatar.vue'
import EmptyState from '../components/EmptyState.vue'
const route = useRoute(),
  auth = useAuthStore(),
  space = useSpaceStore()
const posts = ref<Post[]>([]),
  loading = ref(false),
  error = ref(''),
  cursor = ref<number>(),
  retryMore = ref(false),
  tab = ref('all')
let serial = 0
let activeFilter = ''
const memories = computed(() => route.path === '/memories')
const saved = computed(() => route.path === '/saved')
watch(
  () => route.path,
  () => {
    tab.value = 'all'
  },
  { flush: 'sync' },
)
const filtered = computed(() =>
  posts.value.filter((p) => tab.value !== 'photos' || p.images.length > 0),
)
const filterKey = computed(() => JSON.stringify([route.path, space.search, tab.value]))
const emptyTitle = computed(() =>
  space.search
    ? '没有找到匹配的记录'
    : saved.value
      ? '还没有收藏的小事'
      : tab.value === 'photos'
        ? '还没有照片记录'
        : memories.value || tab.value === 'memories'
          ? '还没有共同记录'
          : '这一页，还等着你们来写',
)
const emptyText = computed(() =>
  space.search
    ? '试试其他关键词，或清除搜索看看其他记录。'
    : saved.value
      ? '遇到喜欢的内容，点一下收藏，就能在这里找到。'
      : tab.value === 'photos'
        ? '分享一张照片，把值得记住的瞬间留下来。'
        : memories.value || tab.value === 'memories'
          ? '发起一段共同回忆，把每个人记得的那一段放在一起。'
          : '照片、一句话、一个旧故事，都可以成为开始。',
)
async function load(more = false) {
  if (activeFilter !== filterKey.value) {
    activeFilter = filterKey.value
    posts.value = []
    cursor.value = undefined
    more = false
  }
  const id = ++serial
  retryMore.value = more
  loading.value = true
  error.value = ''
  try {
    const result = await api.feed({
      kind: memories.value || tab.value === 'memories' ? 'MEMORY' : undefined,
      scope: saved.value ? 'saved' : undefined,
      search: space.search || undefined,
      cursor: more ? cursor.value : undefined,
      photosOnly: tab.value === 'photos',
    })
    if (id === serial) {
      const items = more ? [...posts.value, ...result.items] : result.items
      posts.value = [...new Map(items.map((post) => [post.id, post])).values()]
      cursor.value = result.nextCursor
    }
  } catch (e) {
    if (id === serial) error.value = errorMessage(e)
  } finally {
    if (id === serial) loading.value = false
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
})
function update(post: Post) {
  posts.value = posts.value.map((p) => (p.id === post.id ? post : p))
  if (saved.value && !post.bookmarked) posts.value = posts.value.filter((p) => p.id !== post.id)
}
function deleted(id: number) {
  posts.value = posts.value.filter((p) => p.id !== id)
}
</script>
<template>
  <template v-if="!memories && !saved && !space.search"
    ><section class="hero">
      <img src="/images/mountain.jpg" alt="山间湖泊与安静的小村庄" fetchpriority="high" />
      <div class="hero-label">
        <Leaf :size="13" :stroke-width="1.5" /><span>一些日常，一些我们</span>
      </div>
      <h1>把我们的小事，<br />慢慢记下来。</h1>
      <p>不必是远方，也不必多特别。<br />和你们在一起的日子，本来就值得收藏。</p>
      <div class="hero-footer">
        <button class="button" @click="space.openComposer('MEMORY')">
          写下今天的故事<ArrowUpRight :size="13" /></button
        ><span class="hero-season"
          ><span class="w-7 h-px bg-white/50" /> Little moments, together.</span
        >
      </div>
    </section>
    <section class="paper-panel quick-composer" aria-label="快捷发布">
      <div class="flex gap-3 items-center">
        <Avatar v-if="auth.user" :user="auth.user" :size="33" /><button
          class="compose-prompt"
          @click="space.openComposer()"
        >
          今天，有什么想和朋友们分享的？</button
        ><span class="text-[11px] text-[#6a6e60] max-sm:hidden">随便写写也很好</span>
      </div>
      <div class="compose-tools">
        <div class="flex gap-4 max-sm:gap-3">
          <button class="compose-tool" @click="space.openComposer()">
            <ImagePlus :size="16" />照片 / 日常</button
          ><button class="compose-tool" @click="space.openComposer('MEMORY')">
            <Users :size="16" />共同记录</button
          ><button class="compose-tool" @click="space.openComposer()">
            <Link2 :size="15" />链接
          </button>
        </div>
        <button class="button button-primary button-small" @click="space.openComposer()">
          <Plus :size="13" />记一下
        </button>
      </div>
    </section></template
  >
  <header v-else class="mb-6 pt-2">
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
    <button
      v-if="memories"
      class="button button-primary mt-5"
      @click="space.openComposer('MEMORY')"
    >
      <PenLine :size="14" />发起一段共同回忆
    </button>
  </header>
  <div
    v-if="space.search"
    class="mb-4 flex justify-between items-center gap-3 text-[12px] text-[#627151] bg-[#eaf0df] px-4 py-3 rounded-lg"
  >
    <span class="min-w-0 break-words [overflow-wrap:anywhere]">搜索“{{ space.search }}”</span
    ><button class="text-link shrink-0" @click="space.search = ''">清除筛选</button>
  </div>
  <div class="feed-tabs">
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
    }}</span
    ><span class="text-link !text-[11px]"><ArrowDownWideNarrow :size="12" />按发布时间</span>
  </div>
  <div role="region" aria-label="记录列表" :aria-busy="loading">
    <p v-if="error" class="error-text mb-5" role="alert">
      {{ error
      }}<button class="underline ml-2" :disabled="loading" @click="load(retryMore)">重试</button>
    </p>
    <div v-if="loading && !posts.length" class="loading">
      <LoaderCircle :size="18" class="spinner" />正在翻找小事…
    </div>
    <PostCard
      v-for="post in filtered"
      :key="post.id"
      :post="post"
      @update="update"
      @deleted="deleted"
    /><EmptyState
      v-if="!loading && !error && !filtered.length"
      :title="emptyTitle"
      :text="emptyText"
      ><button v-if="space.search" class="button button-primary mt-3" @click="space.search = ''">
        清除搜索</button
      ><button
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
      </button></EmptyState
    ><button v-if="cursor" class="button w-full" :disabled="loading" @click="load(true)">
      <LoaderCircle v-if="loading" :size="14" class="spinner" /><ArrowDown
        v-else
        :size="14"
      />再往前翻翻
    </button>
    <p
      v-else-if="posts.length && !loading && !error"
      class="flex items-center justify-center gap-2 text-[11px] text-[#686c5f] mt-8"
    >
      <Leaf :size="13" />暂时翻到这里，新的故事还在发生。
    </p>
  </div>
  <div class="flex justify-center items-center gap-1.5 text-[11px] text-[#6a6e62] mt-6">
    <LockKeyhole :size="10" />在这里，熟悉的人才能看见熟悉的故事。
  </div>
</template>
