<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import {
  ArrowUpRight,
  Bell,
  Bookmark,
  Check,
  ChevronRight,
  CircleAlert,
  Coffee,
  Compass,
  FilePenLine,
  House,
  Image,
  Leaf,
  LogOut,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Sprout,
  Users,
  X,
} from '@lucide/vue'
import { router } from './router'
import { useAuthStore } from './stores/auth'
import { useSpaceStore } from './stores/space'
import { errorMessage } from './lib/api'
import { circleCoverUrl } from './lib/circle-appearance'
import Avatar from './components/Avatar.vue'
import ComposerModal from './components/ComposerModal.vue'
import CreateCircleModal from './components/CreateCircleModal.vue'
import PostDetailModal from './components/PostDetailModal.vue'
import PhotoViewer from './components/PhotoViewer.vue'
import SafetyReportModal from './components/SafetyReportModal.vue'
import PublicationModal from './components/PublicationModal.vue'

const auth = useAuthStore()
const space = useSpaceStore()
const route = useRoute()
const offline = ref(!navigator.onLine)
function updateConnection() {
  offline.value = !navigator.onLine
}
window.addEventListener('online', updateConnection)
window.addEventListener('offline', updateConnection)
onBeforeUnmount(() => {
  window.removeEventListener('online', updateConnection)
  window.removeEventListener('offline', updateConnection)
})
watch(
  () => route.fullPath,
  () => {
    space.photoViewer = undefined
  },
)
const searchValue = ref('')
watch(
  () => space.search,
  (value) => {
    searchValue.value = value
  },
)
const simple = computed(() => route.meta.public === true)
const navigation = [
  { path: '/', label: '我们的日常', icon: House },
  { path: '/circles', label: '我的圈子', icon: Users },
  { path: '/memories', label: '共同回忆', icon: Image },
  { path: '/drafts', label: '我的草稿', icon: FilePenLine },
  { path: '/saved', label: '我的收藏', icon: Bookmark },
  { path: '/notifications', label: '消息与回应', icon: Bell },
]
const active = (path: string) => (path === '/' ? route.path === '/' : route.path.startsWith(path))
const friends = computed(() =>
  [
    ...new Map(
      space.circles
        .flatMap((c) => c.members)
        .filter((u) => u.id !== auth.user?.id)
        .map((u) => [u.id, u]),
    ).values(),
  ].slice(0, 5),
)
const dateLabel = new Date().toLocaleDateString('zh-CN', {
  month: 'long',
  day: 'numeric',
  weekday: 'long',
  timeZone: 'Asia/Shanghai',
})
const sectionTitle = computed(() => route.meta.title ?? '我们的日常')
async function logout() {
  try {
    await auth.logout()
    space.reset()
    await router.push('/login')
  } catch (e) {
    space.message(errorMessage(e), true)
  }
}
async function retrySpace() {
  if (space.loading) return
  try {
    await space.load()
  } catch {
    /* 错误原因保留在加载提示中。 */
  }
}
async function search() {
  space.search = searchValue.value.trim()
  if (route.path !== '/') await router.push('/')
}
function clearSearch() {
  searchValue.value = ''
  space.search = ''
}
function expired() {
  auth.user = null
  space.reset()
  if (!simple.value)
    void router.replace({ path: '/login', query: { redirect: route.fullPath, expired: '1' } })
}
window.addEventListener('between:session-expired', expired)
onBeforeUnmount(() => window.removeEventListener('between:session-expired', expired))
watch(
  () => [auth.user?.id, simple.value] as const,
  async ([id, isSimple]) => {
    if (id && !isSimple)
      try {
        await space.load()
      } catch (e) {
        space.message(errorMessage(e), true)
      }
  },
  { immediate: true },
)
</script>

<template>
  <RouterView v-if="simple" />
  <div v-else class="app-shell">
    <p v-if="offline" role="status" class="paper-panel p-3 text-center fixed top-0 inset-x-0 z-50">
      当前网络已断开，未保存的内容请先保留；恢复连接后可重试，写操作不会自动提交。
    </p>
    <aside class="sidebar">
      <RouterLink to="/" class="brand"
        ><span class="brand-symbol">间</span>
        <div class="brand-text">
          <span class="brand-name">之间</span><span class="brand-caption">BETWEEN US</span>
        </div></RouterLink
      >
      <nav aria-label="主导航">
        <RouterLink
          v-for="item in navigation"
          :key="item.path"
          :to="item.path"
          class="nav-link"
          :class="{ active: active(item.path) }"
          ><component :is="item.icon" :size="19" /><span class="nav-label">{{ item.label }}</span
          ><span v-if="item.path === '/notifications' && space.unread" class="badge">{{
            space.unread
          }}</span></RouterLink
        >
      </nav>
      <div class="sidebar-label">
        <span>那些小圈子</span
        ><button
          class="icon-button !size-6"
          aria-label="创建圈子"
          @click="space.createCircleOpen = true"
        >
          <Plus :size="14" />
        </button>
      </div>
      <div class="sidebar-circles">
        <RouterLink
          v-for="circle in space.circles.slice(0, 4)"
          :key="circle.id"
          :to="'/circles/' + circle.id"
          class="sidebar-circle"
          :class="{ archived: circle.status === 'ARCHIVED' }"
          ><img :src="circleCoverUrl(circle)" alt="" /><span class="truncate">{{
            circle.name
          }}</span></RouterLink
        >
      </div>
      <RouterLink v-if="space.archivedCircles.length" to="/circles" class="sidebar-circle mt-1"
        ><span class="size-6 rounded-md bg-[#ecefe6] grid place-items-center text-[11px]">归</span
        ><span class="text-[11px]">已归档 · {{ space.archivedCircles.length }}</span></RouterLink
      >
      <div class="sidebar-note">
        <Sprout :size="19" class="mb-3 text-[#686d5a]" />
        <p>不必很精彩，<br />是我们，就值得记下来。</p>
      </div>
      <div class="sidebar-account" v-if="auth.user">
        <RouterLink to="/profile"><Avatar :user="auth.user" :size="35" /></RouterLink
        ><RouterLink to="/profile" class="account-name flex-1 min-w-0"
          ><div class="text-[12px] text-[#4e5f42] truncate">{{ auth.user.displayName }}</div>
          <div class="text-[11px] text-[#6b6e5e] mt-0.5">去我的小空间</div></RouterLink
        ><button class="icon-button !size-7" aria-label="退出登录" @click="logout">
          <LogOut :size="15" />
        </button>
      </div>
    </aside>
    <div class="workspace">
      <header class="topbar">
        <div class="min-w-0">
          <div class="topbar-greeting">日子慢慢，朋友常在。</div>
          <div class="topbar-title">{{ sectionTitle }}</div>
        </div>
        <div class="flex items-center gap-4 max-sm:gap-2">
          <form class="search-box" role="search" @submit.prevent="search">
            <Search :size="15" class="shrink-0" /><input
              v-model="searchValue"
              aria-label="搜索有权限查看的记录"
              placeholder="找找我们的回忆…"
              maxlength="100"
            /><button v-if="searchValue" type="button" aria-label="清除搜索" @click="clearSearch">
              <X :size="13" /></button
            ><span v-else class="text-[11px] border border-[#dce2d2] rounded px-1 max-sm:hidden"
              >↵</span
            >
          </form>
          <RouterLink
            to="/notifications"
            class="icon-button desktop-bell relative"
            aria-label="查看消息"
            ><Bell :size="18" /><span
              v-if="space.unread"
              class="absolute size-1.5 rounded-full bg-[#c4936a] top-1.5 right-2" /></RouterLink
          ><RouterLink
            v-if="auth.user"
            to="/profile"
            :aria-label="auth.user.displayName + '的个人资料'"
            ><Avatar :user="auth.user" :size="33"
          /></RouterLink>
        </div>
      </header>
      <div class="content-layout">
        <main class="main-column">
          <div
            v-if="space.loadError && route.path !== '/notifications'"
            class="paper-panel p-4 mb-4"
          >
            <p class="error-text" role="alert">圈子与消息暂时未能刷新：{{ space.loadError }}</p>
            <button class="button mt-3" :disabled="space.loading" @click="retrySpace">
              重新加载
            </button>
          </div>
          <RouterView />
        </main>
        <aside class="right-rail" aria-label="圈子与朋友">
          <div class="flex justify-between items-center px-1 text-[11px] text-[#686c5f]">
            <span>{{ dateLabel }}</span
            ><Leaf :size="15" />
          </div>
          <section class="paper-panel rail-panel">
            <div class="section-heading">
              <h2>
                我的圈子<span class="ml-2 text-[11px] text-[#666c5b] font-normal">{{
                  String(space.circles.length).padStart(2, '0')
                }}</span>
              </h2>
              <RouterLink to="/circles" class="text-link"
                >全部<ChevronRight :size="13"
              /></RouterLink>
            </div>
            <RouterLink
              v-for="circle in space.circles.slice(0, 3)"
              :key="circle.id"
              :to="'/circles/' + circle.id"
              class="circle-mini"
              ><img :src="circleCoverUrl(circle)" alt="" />
              <div class="min-w-0 flex-1">
                <strong class="block truncate">{{ circle.name }}</strong>
                <p>{{ circle.memberCount }} 位朋友 · {{ circle.postCount }} 件小事</p>
              </div>
              <ChevronRight :size="13" class="text-[#6b6e62]"
            /></RouterLink>
            <div class="rail-divider" />
            <button
              class="text-link justify-center w-full !text-[#626f56]"
              @click="space.createCircleOpen = true"
            >
              <Plus :size="14" /> 建一个属于你们的圈子
            </button>
          </section>
          <section class="rail-prompt">
            <div class="flex items-center justify-between">
              <small>给回忆一个开头</small><Sparkles :size="18" class="text-[#686e53]" />
            </div>
            <h3>还记得你们<br />第一次见面吗？</h3>
            <p>有些故事，一个人记不完整。</p>
            <button class="text-link mt-4 !text-[#5c704a]" @click="space.openComposer('MEMORY')">
              写下你的版本<ArrowUpRight :size="13" />
            </button>
          </section>
          <section class="paper-panel rail-panel">
            <div class="section-heading">
              <h2>熟悉的面孔</h2>
              <Coffee :size="15" class="text-[#646e54]" />
            </div>
            <div class="flex flex-wrap gap-3.5">
              <div
                v-for="friend in friends"
                :key="friend.id"
                class="flex flex-col items-center gap-2"
              >
                <Avatar :user="friend" :size="34" /><span class="text-[11px] text-[#686e5d]">{{
                  friend.displayName
                }}</span>
              </div>
              <span v-if="!friends.length" class="text-[11px] text-[#686e5d]"
                >邀请第一位朋友，故事就开始了。</span
              >
            </div>
            <p class="text-[11px] text-[#696e5f] mt-4">来自你的圈子，不代表在线状态。</p>
          </section>
          <button class="rail-photo text-left" @click="space.openComposer('NOTE')">
            <img src="/images/forest.jpg" alt="阳光穿过树林" /><span
              class="mb-1 flex items-center gap-1.5"
              ><Compass :size="12" /> 不着急，慢慢来</span
            >
            <h3>让小事，有地方安放。</h3>
          </button>
          <footer class="px-1 text-[11px] text-[#696e62] leading-7">
            <span>之间 · 从朋友开始的分享空间</span><br /><span v-if="auth.config.demo"
              >本地开发版 · 人物与记录均为示例</span
            ><span v-else>私密内测 · 仅邀请加入</span>
            <p class="tracking-[2px] mt-1 text-[#696e5f]">MADE FOR THE MOMENTS.</p>
          </footer>
        </aside>
      </div>
    </div>
    <nav class="mobile-nav" aria-label="移动导航">
      <RouterLink to="/" :class="{ active: route.path === '/' }"
        ><House :size="20" /><span>日常</span></RouterLink
      ><RouterLink to="/circles" :class="{ active: route.path.startsWith('/circles') }"
        ><Users :size="20" /><span>圈子</span></RouterLink
      ><button class="publish-mobile" aria-label="记一件小事" @click="space.openComposer()">
        <Plus :size="23" /></button
      ><RouterLink to="/memories" :class="{ active: route.path === '/memories' }"
        ><Image :size="20" /><span>回忆</span></RouterLink
      ><RouterLink to="/profile" :class="{ active: route.path === '/profile' }"
        ><Settings2 :size="20" /><span>我的</span></RouterLink
      >
    </nav>
  </div>
  <ComposerModal v-if="auth.user" />
  <CreateCircleModal v-if="auth.user" />
  <PostDetailModal v-if="auth.user" />
  <PhotoViewer v-if="auth.user" />
  <SafetyReportModal v-if="auth.user" />
  <PublicationModal v-if="auth.user && !simple" />
  <div
    v-if="space.toast"
    :key="space.toast.id"
    class="toast"
    :class="{ error: space.toast.error }"
    role="status"
  >
    <CircleAlert v-if="space.toast.error" :size="17" /><Check v-else :size="17" /><span>{{
      space.toast.text
    }}</span>
  </div>
</template>
