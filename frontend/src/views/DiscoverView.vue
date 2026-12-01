<script setup lang="ts">
import ResponsiveImage from '../components/ResponsiveImage.vue'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import {
  Compass,
  Search,
  SlidersHorizontal,
  Plus,
  CalendarDays,
  MapPin,
  ArrowUpRight,
  MessageCircle,
  RefreshCw,
  UserPlus,
  Check,
  Flag,
} from '@lucide/vue'
import {
  socialApi,
  parseSocialTags,
  type Author,
  type DiscoverPost,
  type PublicActivity,
  type DiscoverMode,
} from '../lib/social-api'
import { api, errorMessage } from '../lib/api'
import { fullDate } from '../lib/format'
import { useSpaceStore } from '../stores/space'
import { useConfirmationStore } from '../stores/confirmation'
import Avatar from '../components/Avatar.vue'
import BaseModal from '../components/BaseModal.vue'
import PublicPostBody from '../components/PublicPostBody.vue'
import PublicActivityEditor from '../components/PublicActivityEditor.vue'
import type { PublicPost } from '../types'
import '../styles/social.css'

const route = useRoute(),
  space = useSpaceStore(),
  confirmation = useConfirmationStore()
const mode = ref<DiscoverMode>('latest'),
  tab = ref<'posts' | 'activities' | 'mine' | 'authors'>('posts')
const search = ref(''),
  appliedSearch = ref(''),
  interests = ref(''),
  interestsOpen = ref(false)
const posts = ref<DiscoverPost[]>([]),
  activities = ref<PublicActivity[]>([]),
  followed = ref<Author[]>([]),
  author = ref<Author>()
const nextCursor = ref<number>(),
  loading = ref(false),
  error = ref(''),
  busy = ref(false)
const editorOpen = ref(false),
  editingActivity = ref<PublicActivity>(),
  detailActivity = ref<PublicActivity>()
const reader = ref<{ item: DiscoverPost; post: PublicPost }>(),
  readerLoading = ref(false),
  readerOpen = ref(false),
  detailError = ref('')
let serial = 0,
  detailSerial = 0,
  mounted = true
let timer: ReturnType<typeof setInterval> | undefined
const authorKey = computed(() =>
  typeof route.params.key === 'string' ? route.params.key : undefined,
)
const tabs = [
  { value: 'posts', label: '公开日常' },
  { value: 'activities', label: '公开活动' },
  { value: 'authors', label: '我的关注' },
  { value: 'mine', label: '我发起的活动' },
] as const
const activityTime = (value: string) =>
  new Date(value).toLocaleString('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
function searchDiscovery() {
  appliedSearch.value = search.value.trim()
  void load()
}
async function load(more = false) {
  const current = ++serial
  loading.value = true
  error.value = ''
  if (!more) {
    posts.value = []
    activities.value = []
    followed.value = []
    nextCursor.value = undefined
  }
  try {
    const params = {
      mode: mode.value,
      search: appliedSearch.value,
      author: authorKey.value,
      cursor: more ? nextCursor.value : undefined,
    }
    if (tab.value === 'authors') {
      const result = await socialApi.following()
      if (mounted && current === serial) followed.value = result
      return
    }
    if (tab.value === 'posts') {
      const result = await socialApi.posts(params)
      if (mounted && current === serial) {
        posts.value = more
          ? [...new Map([...posts.value, ...result.items].map((item) => [item.id, item])).values()]
          : result.items
        nextCursor.value = result.nextCursor ?? undefined
      }
    } else {
      const result = await socialApi.activities({ ...params, mine: tab.value === 'mine' })
      if (mounted && current === serial) {
        activities.value = more
          ? [
              ...new Map(
                [...activities.value, ...result.items].map((item) => [item.key, item]),
              ).values(),
            ]
          : result.items
        nextCursor.value = result.nextCursor ?? undefined
      }
    }
  } catch (cause) {
    if (mounted && current === serial) error.value = errorMessage(cause)
  } finally {
    if (mounted && current === serial) loading.value = false
  }
}
watch(
  [mode, tab, authorKey, appliedSearch],
  () => {
    void load()
  },
  { immediate: true },
)
watch(
  authorKey,
  async (key) => {
    author.value = undefined
    if (!key) return
    try {
      const result = await socialApi.author(key)
      if (mounted && authorKey.value === key) author.value = result
    } catch (cause) {
      if (authorKey.value === key) error.value = errorMessage(cause)
    }
  },
  { immediate: true },
)
async function follow(person: Author) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await socialApi.follow(person.key, !person.following)
    const active = !person.following
    for (const p of [
      ...posts.value.map((r) => r.author),
      ...activities.value.map((r) => r.author),
      ...followed.value,
      ...(author.value ? [author.value] : []),
    ])
      if (p.key === person.key) p.following = active
    if (mode.value === 'following' || tab.value === 'authors') await load()
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}
async function blockAuthor(person: Author) {
  if (
    busy.value ||
    !(await confirmation.ask({
      title: '屏蔽这位公开作者？',
      message: '双方登录后将互相隐藏公开内容，并停止私信。可以在社区安全中解除。',
      confirmLabel: '屏蔽',
    }))
  )
    return
  busy.value = true
  error.value = ''
  try {
    await socialApi.blockAuthor(person.key)
    reader.value = undefined
    detailActivity.value = undefined
    readerOpen.value = false
    await load()
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}
async function saveInterests() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await socialApi.setInterests(parseSocialTags(interests.value))
    interestsOpen.value = false
    await load()
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}
async function openPost(item: DiscoverPost) {
  detailActivity.value = undefined
  const current = ++detailSerial
  reader.value = undefined
  detailError.value = ''
  readerLoading.value = true
  readerOpen.value = true
  try {
    const result = await api.publicPost(item.token)
    if (mounted && current === detailSerial) reader.value = { item, post: result }
  } catch (cause) {
    if (current === detailSerial) detailError.value = errorMessage(cause)
  } finally {
    if (current === detailSerial) readerLoading.value = false
  }
}
async function openActivity(item: PublicActivity) {
  reader.value = undefined
  const current = ++detailSerial
  detailActivity.value = undefined
  detailError.value = ''
  readerLoading.value = true
  readerOpen.value = true
  try {
    const result = await socialApi.activity(item.key)
    if (mounted && current === detailSerial) detailActivity.value = result
  } catch (cause) {
    if (current === detailSerial) detailError.value = errorMessage(cause)
  } finally {
    if (current === detailSerial) readerLoading.value = false
  }
}
function closeReader() {
  ++detailSerial
  readerOpen.value = false
  reader.value = undefined
  detailActivity.value = undefined
}
async function withdrawActivity(item: PublicActivity) {
  if (
    busy.value ||
    !(await confirmation.ask({
      title: '撤回这场公开活动？',
      message: '撤回后将停止搜索、推荐与其他用户的详情读取。',
      confirmLabel: '撤回公开活动',
    }))
  )
    return
  busy.value = true
  error.value = ''
  try {
    await socialApi.withdrawActivity(item.key, item.revision)
    closeReader()
    await load()
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}
function edit(item?: PublicActivity) {
  editingActivity.value = item
  editorOpen.value = true
}
function visibility() {
  if (document.hidden) {
    ++serial
    loading.value = false
    posts.value = []
    activities.value = []
    closeReader()
  } else void load()
}
onMounted(async () => {
  try {
    const result = await socialApi.preferences()
    if (mounted) interests.value = result.interests.join('，')
  } catch (cause) {
    if (mounted) error.value = errorMessage(cause)
  }
  if (!mounted) return
  document.addEventListener('visibilitychange', visibility)
  timer = setInterval(() => {
    if (!document.hidden && !busy.value && !readerOpen.value && !editorOpen.value) void load()
  }, 60000)
})
onBeforeUnmount(() => {
  mounted = false
  ++serial
  ++detailSerial
  clearInterval(timer)
  document.removeEventListener('visibilitychange', visibility)
})
</script>

<template>
  <header class="social-page-heading discover-heading">
    <div>
      <p class="social-eyebrow">因为喜欢，遇见同频的人</p>
      <h1 class="page-title">{{ author ? author.displayName + '的公开空间' : '去发现' }}</h1>
      <p class="page-description">每一篇日常、每一场活动，都由作者主动选择公开。</p>
    </div>
    <Compass :size="35" class="text-[#78836b] shrink-0" />
  </header>
  <section v-if="author" class="paper-panel p-5 mb-5 flex flex-wrap gap-3 items-center">
    <Avatar :user="author" :size="42" />
    <div class="flex-1">
      <h2 class="font-medium">{{ author.displayName }}</h2>
      <p class="field-hint mt-1">这里只展示作者明确公开的内容</p>
    </div>
    <template v-if="!author.mine"
      ><button class="button button-small" :disabled="busy" @click="follow(author)">
        {{ author.following ? '取消关注' : '关注作者' }}</button
      ><RouterLink
        :to="{ path: '/messages', query: { author: author.key } }"
        class="button button-small button-primary"
        ><MessageCircle :size="14" />发起聊天</RouterLink
      ><button class="text-link" :disabled="busy" @click="blockAuthor(author)">
        屏蔽
      </button></template
    ><RouterLink to="/discover" class="text-link">全部发现</RouterLink>
  </section>
  <div class="social-tabs" role="tablist" aria-label="发现内容类型">
    <button
      v-for="item in tabs"
      :key="item.value"
      role="tab"
      :aria-selected="tab === item.value"
      :class="{ active: tab === item.value }"
      @click="tab = item.value"
    >
      {{ item.label }}
    </button>
  </div>
  <div class="social-discovery-toolbar">
    <form class="social-search" @submit.prevent="searchDiscovery">
      <Search :size="16" /><input
        v-model="search"
        maxlength="100"
        aria-label="搜索公开内容"
        placeholder="搜索主动公开的日常与活动…"
      /><button class="text-link">搜索</button>
    </form>
    <button class="button button-small" @click="interestsOpen = !interestsOpen">
      <SlidersHorizontal :size="14" />我的兴趣
    </button>
  </div>
  <form :aria-busy="busy" v-if="interestsOpen" class="paper-panel p-5 mb-5" @submit.prevent="saveInterests">
    <label class="field"
      ><span class="field-label">你的兴趣（最多 5 项，逗号分隔）</span
      ><input v-model="interests" class="input" maxlength="124" placeholder="摄影，散步，读书"
    /></label>
    <p class="field-hint mt-3 leading-6">
      推荐只使用你填写的兴趣、关注的作者和公开标签。清空后会展示最近公开的内容。
    </p>
    <button class="button button-small button-primary mt-4" :disabled="busy">保存兴趣</button>
  </form>
  <div v-if="tab !== 'authors' && tab !== 'mine'" class="social-actions mb-5">
    <button
      v-for="item in [
        { value: 'latest', label: '最新公开' },
        { value: 'following', label: '关注的作者' },
        { value: 'recommended', label: '兴趣推荐' },
      ] as const"
      :key="item.value"
      class="social-filter"
      :class="{ active: mode === item.value }"
      :aria-pressed="mode === item.value"
      @click="mode = item.value"
    >
      {{ item.label }}</button
    ><button v-if="tab === 'activities'" class="text-link ml-auto" @click="edit()">
      <Plus :size="14" />发起公开活动
    </button>
  </div>
  <div v-if="tab === 'mine'" class="flex justify-between mb-5">
    <p class="field-hint">这里管理独立创建的公开活动</p>
    <button class="text-link" @click="edit()"><Plus :size="14" />发起公开活动</button>
  </div>
  <p v-if="error" class="error-text mb-4" role="alert">
    {{ error }}<button class="text-link ml-3" :disabled="loading" @click="load()">重试</button>
  </p>
  <p :aria-busy="loading"
    v-if="loading && !posts.length && !activities.length"
    class="field-hint py-8 text-center"
    role="status"
  >
    正在寻找公开的故事…
  </p>
  <div v-if="tab === 'posts'" class="discovery-posts">
    <article v-for="item in posts" :key="item.id" class="paper-panel discovery-post">
      <div class="flex items-center gap-3 mb-4">
        <RouterLink :to="'/discover/authors/' + item.author.key"
          ><Avatar :user="item.author" :size="36"
        /></RouterLink>
        <div class="flex-1 min-w-0">
          <RouterLink class="text-sm font-medium" :to="'/discover/authors/' + item.author.key">{{
            item.author.displayName
          }}</RouterLink>
          <p class="field-hint mt-1">{{ item.recommendation }}</p>
        </div>
        <button
          v-if="!item.author.mine"
          class="text-link"
          :disabled="busy"
          @click="follow(item.author)"
        >
          <Check v-if="item.author.following" :size="14" /><UserPlus v-else :size="14" />{{
            item.author.following ? '已关注' : '关注'
          }}
        </button>
      </div>
      <button class="discovery-post-open" @click="openPost(item)">
        <ResponsiveImage
          v-if="item.post.images[0]"
          :src="item.post.images[0].url"
          :alt="item.post.title || '作者公开的照片'"
          class="discovery-cover"
          :width="item.post.images[0].width"
          :height="item.post.images[0].height"
        />
        <h2 class="text-xl font-medium leading-8 wrap-anywhere">
          {{ item.post.title || '一篇日常' }}
        </h2>
        <p class="discovery-excerpt">{{ item.post.body }}</p>
        <span class="text-link mt-4">读这篇日常<ArrowUpRight :size="14" /></span>
      </button>
      <div class="flex flex-wrap gap-2 mt-4">
        <span v-for="tag in item.tags" :key="tag" class="social-tag"># {{ tag }}</span
        ><small class="field-hint ml-auto self-center">{{ fullDate(item.post.createdAt) }}</small>
      </div>
    </article>
  </div>
  <div v-else-if="tab === 'authors'" class="space-y-4">
    <article
      v-for="person in followed"
      :key="person.key"
      class="paper-panel p-5 flex items-center gap-3"
    >
      <Avatar :user="person" :size="40" /><RouterLink
        :to="'/discover/authors/' + person.key"
        class="flex-1 text-sm font-medium"
        >{{ person.displayName }}</RouterLink
      ><button class="button button-small" :disabled="busy" @click="follow(person)">
        取消关注
      </button>
    </article>
  </div>
  <div v-else class="space-y-4">
    <article v-for="item in activities" :key="item.key" class="paper-panel public-activity-card">
      <div class="flex gap-4 items-start">
        <div class="public-activity-date">
          <CalendarDays :size="22" /><span>{{
            new Date(item.startsAt).toLocaleDateString('zh-CN', {
              timeZone: 'Asia/Shanghai',
              month: 'numeric',
              day: 'numeric',
            })
          }}</span>
        </div>
        <div class="flex-1 min-w-0">
          <p class="field-hint mb-2">{{ item.active ? item.recommendation : '已撤回' }}</p>
          <button class="text-left" @click="openActivity(item)">
            <h2 class="text-lg font-medium wrap-anywhere">{{ item.title }}</h2>
          </button>
          <p class="text-xs mt-2 leading-6">
            {{ activityTime(item.startsAt) }} — {{ activityTime(item.endsAt) }}（北京时间）
          </p>
          <p v-if="item.location" class="text-xs flex gap-1.5 mt-1">
            <MapPin :size="13" />{{ item.location }}
          </p>
        </div>
      </div>
      <p class="discovery-excerpt mt-4">{{ item.description }}</p>
      <div class="social-actions mt-4">
        <RouterLink :to="'/discover/authors/' + item.author.key" class="text-link">{{
          item.author.displayName
        }}</RouterLink
        ><span v-for="tag in item.tags" :key="tag" class="social-tag"># {{ tag }}</span
        ><template v-if="item.author.mine && item.active"
          ><button class="text-link ml-auto" @click="edit(item)">编辑活动</button
          ><button class="text-link" :disabled="busy" @click="withdrawActivity(item)">
            撤回
          </button></template
        ><button v-else class="text-link ml-auto" @click="openActivity(item)">
          查看活动<ArrowUpRight :size="13" />
        </button>
      </div>
    </article>
  </div>
  <div
    v-if="!loading && !posts.length && !activities.length && !followed.length"
    class="paper-panel social-empty"
  >
    <Compass :size="32" class="opacity-50" />
    <h2 class="text-lg mt-4">
      {{
        mode === 'following' || tab === 'authors'
          ? '关注的故事会在这里相遇'
          : '公开的故事，慢慢积攒'
      }}
    </h2>
    <p class="field-hint mt-3 leading-7">
      {{
        appliedSearch
          ? '没有找到匹配的公开内容，试试换个关键词。'
          : '只有作者另行确认加入发现的内容才会出现。你可以从自己日常的分享预览中加入。'
      }}
    </p>
    <button class="text-link mt-5" @click="load()"><RefreshCw :size="14" />刷新看看</button>
  </div>
  <button v-if="nextCursor" class="button w-full mt-5" :disabled="loading" @click="load(true)">
    {{ loading ? '正在读取…' : '再看一些' }}
  </button>
  <PublicActivityEditor
    :open="editorOpen"
    :activity="editingActivity"
    @close="editorOpen = false"
    @saved="load()"
  />
  <BaseModal
    :open="readerOpen"
    :title="detailActivity ? '公开活动' : '公开日常'"
    wide
    @close="closeReader"
    ><p :aria-busy="readerLoading" v-if="readerLoading" class="field-hint" role="status">正在核对公开授权…</p>
    <p v-if="detailError" class="error-text" role="alert">{{ detailError }}</p>
    <template v-if="reader"
      ><PublicPostBody :post="reader.post" />
      <div class="social-actions mt-6 pt-4 border-t border-[#e0e5d7]">
        <RouterLink
          class="text-link"
          :to="'/discover/authors/' + reader.item.author.key"
          @click="closeReader"
          >作者的公开空间</RouterLink
        ><button
          v-if="reader.post.canReport"
          class="text-link ml-auto"
          @click="space.safetyReport = { publicToken: reader.item.token }"
        >
          <Flag :size="13" />举报日常
        </button>
      </div></template
    >
    <template v-if="detailActivity"
      ><h2 class="text-2xl font-medium mb-4 wrap-anywhere">{{ detailActivity.title }}</h2>
      <p class="text-sm leading-8 whitespace-pre-wrap wrap-anywhere">
        {{ detailActivity.description }}
      </p>
      <p class="field-hint mt-5 leading-7">
        {{ activityTime(detailActivity.startsAt) }} —
        {{ activityTime(detailActivity.endsAt) }}（北京时间）<br />{{
          detailActivity.location || '未填写公开地点'
        }}
      </p>
      <div class="social-actions mt-5">
        <RouterLink
          class="text-link"
          :to="'/discover/authors/' + detailActivity.author.key"
          @click="closeReader"
          >{{ detailActivity.author.displayName }}的公开空间</RouterLink
        ><RouterLink
          v-if="!detailActivity.author.mine && detailActivity.active"
          class="button button-small"
          :to="{ path: '/messages', query: { author: detailActivity.author.key } }"
          ><MessageCircle :size="14" />联系发起人</RouterLink
        ><button
          v-if="!detailActivity.author.mine"
          class="text-link"
          :disabled="busy"
          @click="blockAuthor(detailActivity.author)"
        >
          屏蔽作者
        </button>
      </div>
      <p class="field-hint mt-5">
        是否参加可先与发起人沟通，本站不会自动报名或发送邀请。
      </p></template
    >
  </BaseModal>
</template>
