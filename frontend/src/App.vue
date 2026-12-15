<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import {
  Bell,
  Bookmark,
  BookHeart,
  Clock3,
  ChevronRight,
  Moon,
  Sun,
  BookOpen,
  Check,
  CircleAlert,
  CheckCheck,
  Compass,
  FilePenLine,
  MessageSquareText,
  House,
  Heart,
  LogOut,
  MessageCircle,
  Plus,
  Search,
  ShieldCheck,
  UserRound,
  Users,
  X,
} from '@lucide/vue'
import { router } from './router'
import { useAuthStore } from './stores/auth'
import { useSpaceStore } from './stores/space'
import { useConfirmationStore } from './stores/confirmation'
import { circleCoverUrl, preferredCircles } from './lib/circle-appearance'
import Avatar from './components/Avatar.vue'
import BrandMark from './components/BrandMark.vue'
import ResponsiveImage from './components/ResponsiveImage.vue'
import { lazyFeature } from './lib/lazy-feature'
import { flushLocalEditors } from './lib/local-drafts'
const ComposerModal = lazyFeature(() => import('./components/ComposerModal.vue'))
const CreateCircleModal = lazyFeature(() => import('./components/CreateCircleModal.vue'))
const PostDetailModal = lazyFeature(() => import('./components/PostDetailModal.vue'))
const PhotoViewer = lazyFeature(() => import('./components/PhotoViewer.vue'))
const SafetyReportModal = lazyFeature(() => import('./components/SafetyReportModal.vue'))
const PublicationModal = lazyFeature(() => import('./components/PublicationModal.vue'))
import ConfirmationDialog from './components/ConfirmationDialog.vue'
import UndoNotices from './components/UndoNotices.vue'
import NotificationPreview from './components/NotificationPreview.vue'
import NotificationDestination from './components/NotificationDestination.vue'
import SignedOutScreen from './components/SignedOutScreen.vue'
import WritingStatus from './components/WritingStatus.vue'
import AccountSecurityNotice from './components/AccountSecurityNotice.vue'
import SiteMaintenanceNotice from './components/SiteMaintenanceNotice.vue'
import AppUtilities from './components/AppUtilities.vue'
import FeedbackErrors from './components/FeedbackErrors.vue'
import { useOperationFeedback } from './composables/use-operation-feedback'
import { useFeedbackStore } from './stores/feedback'
import './styles/social-shell.css'
import { useNoticeStore } from './stores/notice'
import ListRefreshNotice from './components/ListRefreshNotice.vue'
import { useJoinRequestStore } from './stores/join-requests'
import { useOccasionStore } from './stores/occasions'
import { useNotificationPreferenceStore } from './stores/notification-preferences'
import { useNotificationUnreadStore } from './stores/notification-unread'
import './styles/notification-unread.css'
import { useCapsuleNoticeStore } from './stores/capsule-notices'
import { useSharedItemNoticeStore } from './stores/shared-item-notices'
import { useHomepageStore } from './stores/homepage'
import { useAccessibilityStore } from './stores/accessibility'
import { useBottomNavigation } from './composables/use-bottom-navigation'
import { useSearchInput } from './composables/use-search-input'
import { businessActivityEnabled } from './lib/business-activity'
import { accountRestricted } from './lib/account-access'

const mobileNavigation = ref<HTMLElement>()
useBottomNavigation(mobileNavigation)

const auth = useAuthStore()
const route = useRoute()
const mobileSearchOpen = ref(false)
const topbarSearchInput = ref<HTMLInputElement>()
const space = useSpaceStore()
// 首次打开后保留组件实例，关闭时仍执行原有草稿保存和清理流程。
const opened = ref([false, false, false, false, false, false])
watch(
  () => [
    space.composer,
    space.createCircleOpen,
    space.postId,
    space.photoViewer,
    space.safetyReport,
    space.publicationPostId,
  ],
  (values) => {
    values.forEach((value, index) => {
      if (value) opened.value[index] = true
    })
  },
  { immediate: true, flush: 'sync' },
)
const reportFailure = useOperationFeedback()
const feedback = useFeedbackStore()
const notice = useNoticeStore()
const joins = useJoinRequestStore()
const occasions = useOccasionStore()
const notificationAlerts = useNotificationPreferenceStore()
const notificationUnread = useNotificationUnreadStore()
const capsuleNotices = useCapsuleNoticeStore()
const sharedItemNotices = useSharedItemNoticeStore()
const homepage = useHomepageStore()
const accessibility = useAccessibilityStore()
watch(
  () => [
    accessibility.preferences.largeText,
    accessibility.preferences.highContrast,
    accessibility.preferences.reducedMotion,
    accessibility.preferences.darkMode,
  ],
  ([largeText, highContrast, reducedMotion, darkMode]) => {
    const root = document.documentElement
    root.toggleAttribute('data-accessibility-large-text', largeText)
    root.toggleAttribute('data-accessibility-high-contrast', highContrast)
    root.toggleAttribute('data-accessibility-reduced-motion', reducedMotion)
    root.toggleAttribute('data-between-dark', darkMode)
    document
      .querySelector<HTMLMetaElement>('meta[name="theme-color"]')
      ?.setAttribute('content', darkMode ? '#14171d' : '#f5f6f8')
  },
  { immediate: true },
)
watch(
  () => space.refreshKey,
  () => {
    void homepage.refreshRecent()
  },
)
const sidebarCircles = computed(() => preferredCircles(space.circles, homepage.favorites))
let notificationRefresh: ReturnType<typeof setInterval> | undefined
watch(
  [() => auth.user?.id, () => auth.contentHidden, () => businessActivityEnabled.value],
  ([id, hidden, enabled]) => {
    clearInterval(notificationRefresh)
    notificationAlerts.reset()
    notificationUnread.reset()
    if (!id || hidden || !enabled) return
    void notificationAlerts.refresh()
    void notificationUnread.refresh()
    notificationRefresh = setInterval(() => {
      if (!document.hidden) void notificationAlerts.refresh()
      if (!document.hidden) void notificationUnread.refresh()
    }, 30000)
  },
  { immediate: true, flush: 'sync' },
)
watch(
  [() => space.notifications, () => notice.unread, () => occasions.unread],
  () => {
    if (auth.user && !auth.contentHidden && businessActivityEnabled.value)
      void notificationAlerts.refresh()
    if (auth.user && !auth.contentHidden && businessActivityEnabled.value)
      void notificationUnread.refresh()
  },
  { deep: true },
)
onBeforeUnmount(() => clearInterval(notificationRefresh))
function refreshUnread() {
  if (auth.user && !auth.contentHidden && !document.hidden && businessActivityEnabled.value)
    void notificationUnread.refresh()
}
window.addEventListener('focus', refreshUnread)
document.addEventListener('visibilitychange', refreshUnread)
window.addEventListener('between:security-read', refreshUnread)
window.addEventListener('between:security-updated', refreshUnread)
onBeforeUnmount(() => {
  window.removeEventListener('focus', refreshUnread)
  document.removeEventListener('visibilitychange', refreshUnread)
  window.removeEventListener('between:security-read', refreshUnread)
  window.removeEventListener('between:security-updated', refreshUnread)
})
watch([() => capsuleNotices.unread, () => sharedItemNotices.unread, () => joins.total], () => {
  if (auth.user && !auth.contentHidden && businessActivityEnabled.value)
    void notificationUnread.refresh()
})
watch(
  () => notificationUnread.lastRead,
  (result) => {
    if (!result) return
    const ids = new Set(result.ids)
    if (['responses', 'comments', 'mentions', 'contributions'].includes(result.category))
      space.markResponsesRead(result.ids)
    if (result.category === 'announcements')
      result.announcements.forEach((item) => notice.markRead(item.id, item.revision))
    if (result.category === 'occasions' || result.category === 'activities')
      occasions.items = occasions.items.map((item) =>
        ids.has(item.id) ? { ...item, read: true } : item,
      )
    if (result.category === 'capsules')
      capsuleNotices.items = capsuleNotices.items.map((item) =>
        ids.has(item.id) ? { ...item, read: true } : item,
      )
    if (result.category === 'items')
      sharedItemNotices.items = sharedItemNotices.items.map((item) =>
        ids.has(item.id) ? { ...item, read: true } : item,
      )
    if (result.category === 'requests') void joins.load()
  },
  { flush: 'sync' },
)
let occasionTimer: ReturnType<typeof setInterval> | undefined
watch(
  [() => auth.user?.id, () => auth.contentHidden, () => businessActivityEnabled.value],
  ([id, hidden, enabled]) => {
    clearInterval(occasionTimer)
    occasions.reset()
    if (!id || hidden || !enabled) return
    void occasions.load()
    occasionTimer = setInterval(() => {
      if (document.visibilityState === 'visible') void occasions.load()
    }, 30000)
  },
  { immediate: true, flush: 'sync' },
)
onBeforeUnmount(() => clearInterval(occasionTimer))
watch(
  () => auth.user?.id,
  () => joins.reset(),
  { flush: 'sync' },
)
watch(
  () => auth.contentHidden,
  (hidden) => {
    if (hidden) joins.reset()
  },
  { flush: 'sync' },
)
const confirmation = useConfirmationStore()
const mainContent = ref<HTMLElement>()
function focusMain() {
  const target = mainContent.value ?? document.querySelector<HTMLElement>('main')
  if (!target) return
  target.tabIndex = -1
  target.focus({ preventScroll: true })
}
watch(
  () => route.path,
  async () => {
    await nextTick()
    // 同页筛选不移动焦点，打开中的模态弹窗也继续保有焦点。
    if (!document.querySelector('dialog[open]')) focusMain()
  },
  { flush: 'post' },
)
const routeLoadError = ref(false)
function navigationFailed() {
  routeLoadError.value = true
}
async function reloadPage() {
  try {
    await flushLocalEditors()
    window.location.reload()
  } catch {
    space.message('本机草稿暂时未能保存，请先保留输入内容后重试。', true)
  }
}
window.addEventListener('between:route-load-error', navigationFailed)
onBeforeUnmount(() => window.removeEventListener('between:route-load-error', navigationFailed))
watch(
  () => route.fullPath,
  () => {
    routeLoadError.value = false
    feedback.reset()
  },
)
onBeforeUnmount(() => {
  confirmation.cancel()
})
watch(
  () => route.fullPath,
  () => {
    confirmation.cancel()
    space.photoViewer = undefined
  },
)
watch(
  () => auth.user,
  (user) => {
    if (!user) {
      confirmation.cancel()
      space.reset()
      notice.reset()
    }
  },
  { flush: 'sync' },
)
watch(
  () => auth.contentHidden,
  (hidden) => {
    if (hidden) {
      confirmation.cancel()
      space.reset()
      notice.reset()
    }
  },
  { flush: 'sync' },
)
const {
  text: searchValue,
  input: searchInput,
  submit: submitSearch,
  choose: chooseSearch,
  cancel: cancelSearch,
  compositionStart: searchCompositionStart,
  compositionEnd: searchCompositionEnd,
} = useSearchInput(
  () => space.search,
  (value) => {
    void search(value)
  },
)
watch(() => [route.path, auth.user?.id, auth.contentHidden], cancelSearch, { flush: 'sync' })
const hasTopbarSearch = computed(
  () =>
    !['/', '/memories', '/saved', '/admin/operations'].includes(route.path) &&
    !route.path.startsWith('/discover') &&
    !route.path.startsWith('/help'),
)
const mobileSearchExpanded = computed(() => mobileSearchOpen.value || Boolean(searchValue.value))
watch(
  () => route.path,
  () => {
    if (!searchValue.value) mobileSearchOpen.value = false
  },
)
async function toggleMobileSearch() {
  if (mobileSearchExpanded.value && !searchValue.value) {
    mobileSearchOpen.value = false
    return
  }
  mobileSearchOpen.value = true
  await nextTick()
  topbarSearchInput.value?.focus()
}
const simple = computed(() => route.meta.public === true || route.path === '/preservation')
const navigation = computed(() => [
  { path: '/', label: '我们的日常', icon: House },
  { path: '/circles', label: '我的圈子', icon: Users },
  { path: '/memories', label: '共同回忆', icon: BookOpen },
  { path: '/discover', label: '去发现', icon: Compass },
  { path: '/notifications', label: '通知中心', icon: Bell },
  { path: '/profile', label: '我的空间', icon: UserRound },
])
const secondaryNavigation = computed(() => [
  {
    label: '我的记录',
    items: [
      { path: '/drafts', label: '我的草稿', icon: FilePenLine },
      { path: '/saved', label: '我的收藏', icon: Bookmark },
      { path: '/memories/timeline', label: '回忆时间轴', icon: Clock3 },
      { path: '/memory-books', label: '回忆册', icon: BookHeart },
    ],
  },
  {
    label: '更多工具',
    items: [
      { path: '/circle-todos', label: '圈子待办', icon: CheckCheck },
      { path: '/relationships', label: '关系档案', icon: Heart },
      { path: '/help', label: '反馈与帮助', icon: MessageSquareText },
      ...(notice.canManage ? [{ path: '/admin', label: '站点管理', icon: ShieldCheck }] : []),
    ],
  },
])
const active = (path: string) =>
  route.path === path || (path !== '/' && route.path.startsWith(path + '/'))
const primaryActive = (path: string) => path === '/memories' ? route.path === path : active(path)
function toggleTheme() {
  accessibility.preferences.darkMode = !accessibility.preferences.darkMode
  if (!accessibility.persist()) space.message('主题已切换，此设备暂时无法保存偏好。', true)
}
function focusSearch(event: KeyboardEvent) {
  if (
    event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey ||
    !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k' || simple.value ||
    !auth.user || auth.contentHidden || accountRestricted.value || document.querySelector('dialog[open]') ||
    (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]'))
  ) return
  // 复用现有输入框，保留搜索范围、搜索历史和组合输入处理。
  const input = mainContent.value?.querySelector<HTMLInputElement>('.content-search-input input')
    ?? topbarSearchInput.value
  if (!input) return
  event.preventDefault()
  if (input === topbarSearchInput.value) mobileSearchOpen.value = true
  void nextTick(() => {
    input.focus({ preventScroll: true })
    if (input !== topbarSearchInput.value) input.scrollIntoView({ block: 'center' })
  })
}
window.addEventListener('keydown', focusSearch)
onBeforeUnmount(() => window.removeEventListener('keydown', focusSearch))
const personalSection = computed(
  () =>
    !circleSection.value &&
    !memorySection.value &&
    [
      '/profile',
      '/security',
      '/community-safety',
      '/drafts',
      '/saved',
      '/relationships',
      '/mood-journals',
      '/circle-todos',
      '/preservation',
      '/data-migration',
      '/data-export',
      '/trash',
      '/capsules',
      '/draft-collaborations',
      '/admin',
    ].some((path) => route.path === path || route.path.startsWith(path + '/')),
)
const circleSection = computed(
  () =>
    route.path === '/circle-todos' ||
    (route.path === '/capsules' && typeof route.query.circle === 'string'),
)
const memorySection = computed(
  () =>
    route.path === '/memory-books' ||
    route.path.startsWith('/draft-collaborations') ||
    (route.path === '/capsules' && typeof route.query.circle !== 'string'),
)
const readingPage = computed(() => ['/', '/memories', '/saved'].includes(route.path))
const sectionTitle = computed(() => route.meta.title ?? '我们的日常')
async function logout() {
  const report = reportFailure.capture()
  try {
    await auth.logout()
    space.reset()
    notice.reset()
    try {
      await router.replace('/login')
    } catch {
      /* 隐私屏已卸载旧页面，登录模块失败只显示安全重试入口。 */
    }
  } catch (e) {
    report(e, logout, '重试退出')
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
async function search(value: string) {
  if (value && !['/', '/saved', '/memories'].includes(route.path)) {
    await router.push('/')
    await nextTick()
  }
  space.search = value
}
function clearSearch() {
  chooseSearch('')
}
function expired() {
  // 主动退出中的旧读取可能迟到 401，不应覆盖正常退出或重复跳转。
  if (!auth.user || auth.loggingOut) return
  auth.user = null
  auth.contentHidden = true
  space.reset()
  notice.reset()
  if (!simple.value)
    void router
      .replace({ path: '/login', query: { redirect: route.fullPath, expired: '1' } })
      .catch(() => {})
}
window.addEventListener('between:session-expired', expired)
onBeforeUnmount(() => window.removeEventListener('between:session-expired', expired))
function restricted() {
  if (!auth.user || auth.loggingOut) return
  businessActivityEnabled.value = false
  confirmation.cancel()
  space.reset()
  notice.reset()
  joins.reset()
  if (route.path !== '/preservation') void router.replace('/preservation').catch(() => {})
}
window.addEventListener('between:account-restricted', restricted)
onBeforeUnmount(() => window.removeEventListener('between:account-restricted', restricted))
watch(
  [() => auth.user?.id, () => simple.value],
  async ([id, isSimple]) => {
    if (!id) notice.reset()
    if (id && !isSimple && !auth.contentHidden) {
      void notice.load()
      void joins.load()
      try {
        await space.load()
      } catch (e) {
        /* 已加载模块继续显示，失败模块在对应页面提示。 */
      }
    }
  },
  { immediate: true },
)
</script>

<template>
  <a class="skip-link" href="#main-content" @click.prevent="focusMain">跳到主要内容</a>
  <SiteMaintenanceNotice />
  <RouterView v-if="simple" />
  <main v-else-if="accountRestricted" class="signed-out-screen" role="status">
    <p>正在打开账号保存设置…</p>
    <RouterLink to="/preservation" class="button">打开保存设置</RouterLink>
  </main>
  <SignedOutScreen v-else-if="!auth.user || auth.contentHidden" />
  <div v-else class="app-shell" :data-page="route.path.split('/')[1] || 'home'">
    <aside class="sidebar">
      <RouterLink to="/" class="brand" aria-label="之间首页"
        ><BrandMark />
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
          :class="{ active: primaryActive(item.path) }"
          :aria-current="primaryActive(item.path) ? 'page' : undefined"
          :aria-label="item.label"
          :title="item.label"
          ><component :is="item.icon" :size="19" aria-hidden="true" /><span class="nav-label">{{
            item.label
          }}</span
          ><span
            v-if="item.path === '/notifications' && notificationUnread.total"
            class="badge"
            role="img"
            :aria-label="notificationUnread.total + ' 条未读通知'"
            >{{ notificationUnread.total > 99 ? '99+' : notificationUnread.total }}</span
          ></RouterLink
        >
        <details
          v-for="group in secondaryNavigation"
          :key="group.label"
          class="sidebar-nav-group"
          :open="group.label === '我的记录' || group.items.some((item) => active(item.path))"
        >
          <summary>{{ group.label }}</summary>
          <RouterLink
            v-for="item in group.items"
            :key="item.path"
            :to="item.path"
            class="nav-link"
            :class="{ active: active(item.path) }"
            :aria-current="active(item.path) ? 'page' : undefined"
          >
            <component :is="item.icon" :size="18" aria-hidden="true" /><span class="nav-label">{{
              item.label
            }}</span>
          </RouterLink>
        </details>
        <div class="sidebar-label">
          <span>常用圈子</span
          ><button
            class="icon-button sidebar-create-circle"
            aria-label="创建圈子"
            @click="space.createCircleOpen = true"
          >
            <Plus :size="14" />
          </button>
        </div>
        <div class="sidebar-circles">
          <RouterLink
            v-for="circle in sidebarCircles.slice(0, 4)"
            :key="circle.id"
            :to="'/circles/' + circle.id"
            class="sidebar-circle"
            :class="{ archived: circle.status === 'ARCHIVED' }"
            ><ResponsiveImage
              :src="circleCoverUrl(circle)"
              sizes="28px"
              alt=""
              fallback="quiet"
              class="sidebar-circle-cover"
            /><span class="truncate">{{ circle.name }}</span></RouterLink
          >
        </div>
        <RouterLink v-if="space.archivedCircles.length" to="/circles" class="sidebar-circle mt-1"
          ><span class="size-6 rounded-md bg-[var(--theme-surface-soft)] grid place-items-center text-[11px]">归</span
          ><span class="text-[11px]">已归档 · {{ space.archivedCircles.length }}</span></RouterLink
        >
        <details v-if="homepage.recent.length" class="sidebar-nav-group sidebar-recent">
          <summary>最近浏览</summary>
          <p class="sidebar-recent-note">仅自己可见</p>
          <button
            v-for="post in homepage.recent.slice(0, 5)"
            :key="post.postId"
            type="button"
            class="sidebar-recent-item"
            :aria-label="'打开最近浏览：' + (post.title || post.snippet || '一条日常记录')"
            @click="space.postId = post.postId"
          >
            {{ post.title || post.snippet || '一条日常记录' }}
          </button>
        </details>
      </nav>
      <div class="sidebar-account" v-if="auth.user">
        <RouterLink to="/profile"><Avatar :user="auth.user" :size="35" /></RouterLink
        ><RouterLink to="/profile" class="account-name flex-1 min-w-0"
          ><div class="text-[12px] text-[var(--theme-ink)] truncate">{{ auth.user.displayName }}</div>
          <div class="text-[11px] text-[var(--theme-ink)] mt-0.5">查看个人资料</div></RouterLink
        ><button
          type="button"
          class="sidebar-logout"
          aria-label="退出登录"
          title="退出登录"
          @click="logout"
        >
          <LogOut :size="17" /><span>退出登录</span>
        </button>
      </div>
    </aside>
    <div class="workspace">
      <header class="topbar">
        <div class="topbar-location min-w-0">
          <RouterLink to="/" class="mobile-brand" aria-label="之间首页">
            <BrandMark :size="28" /><span>之间</span>
          </RouterLink>
          <RouterLink to="/" class="topbar-edition">之间</RouterLink>
          <ChevronRight class="topbar-separator" :size="15" aria-hidden="true" />
          <div class="topbar-title">{{ sectionTitle }}</div>
        </div>
        <div class="topbar-actions flex items-center gap-4 max-sm:gap-2">
          <button
            v-if="hasTopbarSearch"
            type="button"
            class="icon-button topbar-search-toggle"
            :class="{ active: mobileSearchExpanded }"
            :aria-expanded="mobileSearchExpanded"
            aria-controls="topbar-search-form"
            :aria-label="mobileSearchExpanded ? '收起搜索' : '展开搜索'"
            @click="toggleMobileSearch"
          >
            <Search :size="19" aria-hidden="true" /><span>搜索</span>
          </button>
          <form
            v-if="hasTopbarSearch"
            id="topbar-search-form"
            class="search-box"
            :class="{ 'mobile-search-open': mobileSearchExpanded }"
            role="search"
            @submit.prevent="submitSearch"
          >
            <Search :size="15" class="shrink-0" /><input
              ref="topbarSearchInput"
              :value="searchValue"
              @input="searchInput"
              @compositionstart="searchCompositionStart"
              @compositionend="searchCompositionEnd"
              autocomplete="off"
              aria-keyshortcuts="Control+k Meta+k"
              aria-label="搜索有权限查看的记录"
              placeholder="搜索记录、日期或地点"
              maxlength="100"
            /><button v-if="searchValue" type="button" aria-label="清除搜索" @click="clearSearch">
              <X :size="13" /></button
            ><kbd v-else aria-hidden="true">Ctrl K</kbd>
          </form>
          <button
            type="button"
            class="icon-button theme-switch"
            aria-label="深色模式"
            :aria-pressed="accessibility.preferences.darkMode"
            :title="accessibility.preferences.darkMode ? '切换至浅色模式' : '切换至深色模式'"
            @click="toggleTheme"
          >
            <Sun v-if="accessibility.preferences.darkMode" :size="19" aria-hidden="true" />
            <Moon v-else :size="19" aria-hidden="true" />
          </button>
          <nav class="social-header-links" aria-label="社交入口">
            <RouterLink to="/messages" class="icon-button" aria-label="打开私信"
              ><MessageCircle :size="19" aria-hidden="true" /><span>私信</span></RouterLink
            >
          </nav>
          <NotificationPreview />
          <AppUtilities />
          <button type="button" class="button button-primary header-create" @click="space.openComposer()">
            <Plus :size="18" aria-hidden="true" /><span>记一件小事</span>
          </button>
          <RouterLink
            v-if="auth.user"
            to="/profile"
            class="topbar-profile-link"
            :aria-label="auth.user.displayName + '的个人资料'"
            ><Avatar :user="auth.user" :size="33"
          /></RouterLink>
        </div>
      </header>
      <div
        class="content-layout content-layout-single"
        :class="{ 'content-layout-reading': readingPage }"
      >
        <main
          id="main-content"
          ref="mainContent"
          tabindex="-1"
          class="main-column"
          :class="{ 'main-column-compact': route.path === '/' }"
        >
          <AccountSecurityNotice :key="auth.user.id" />
          <WritingStatus inline />
          <div v-if="routeLoadError" class="paper-panel p-4 mb-4" role="alert">
            <p>页面资源暂时没有加载完成，你当前已经打开的内容仍保留。</p>
            <button type="button" class="button mt-3" @click="reloadPage">重新加载页面</button>
          </div>
          <div
            v-if="
              !space.refreshNotice &&
              (space.circlesError || space.archivedError) &&
              route.path !== '/notifications'
            "
            class="paper-panel p-4 mb-4"
          >
            <p class="error-text" role="alert">
              圈子暂时未能刷新：{{ space.circlesError || space.archivedError }}
            </p>
            <button class="button mt-3" :disabled="space.loading" @click="retrySpace">
              重新加载
            </button>
          </div>
          <ListRefreshNotice />
          <FeedbackErrors />
          <RouterView />
        </main>
      </div>
    </div>
    <nav ref="mobileNavigation" class="mobile-nav" aria-label="移动导航">
      <RouterLink
        to="/"
        :class="{ active: route.path === '/' }"
        :aria-current="route.path === '/' ? 'page' : undefined"
        ><span class="mobile-nav-icon" aria-hidden="true"><House :size="20" /></span
        ><span class="mobile-nav-label">日常</span></RouterLink
      ><RouterLink
        to="/circles"
        :class="{ active: active('/circles') || active('/join-requests') || circleSection }"
        :aria-current="
          active('/circles') || active('/join-requests') || circleSection ? 'page' : undefined
        "
        ><span class="mobile-nav-icon" aria-hidden="true"><Users :size="20" /></span
        ><span class="mobile-nav-label">圈子</span></RouterLink
      ><button class="publish-mobile" aria-label="记一件小事" @click="space.openComposer()">
        <span class="mobile-nav-icon" aria-hidden="true"><Plus :size="23" /></span
        ><span class="mobile-nav-label">发布</span></button
      ><RouterLink
        to="/memories"
        :class="{ active: active('/memories') || memorySection }"
        :aria-current="active('/memories') || memorySection ? 'page' : undefined"
        ><span class="mobile-nav-icon" aria-hidden="true"><BookOpen :size="20" /></span
        ><span class="mobile-nav-label">回忆</span></RouterLink
      ><RouterLink
        to="/profile"
        :class="{ active: personalSection }"
        :aria-current="personalSection ? 'page' : undefined"
        ><span class="mobile-nav-icon" aria-hidden="true"><UserRound :size="20" /></span
        ><span class="mobile-nav-label">我的</span></RouterLink
      >
    </nav>
  </div>
  <WritingStatus v-if="simple && !auth.contentHidden && !accountRestricted" />
  <ComposerModal
    v-if="
      opened[0] &&
      !auth.contentHidden &&
      !accountRestricted &&
      (auth.user || route.path === '/offline')
    "
  />
  <CreateCircleModal v-if="opened[1] && auth.user && !auth.contentHidden && !accountRestricted" />
  <PostDetailModal v-if="opened[2] && auth.user && !auth.contentHidden && !accountRestricted" />
  <NotificationDestination
    v-if="auth.user && !auth.contentHidden && !accountRestricted && !simple"
  />
  <PhotoViewer v-if="opened[3] && auth.user && !auth.contentHidden && !accountRestricted" />
  <SafetyReportModal v-if="opened[4] && auth.user && !auth.contentHidden && !accountRestricted" />
  <PublicationModal
    v-if="opened[5] && auth.user && !auth.contentHidden && !accountRestricted && !simple"
  />
  <ConfirmationDialog />
  <UndoNotices v-if="auth.user && !auth.contentHidden && !accountRestricted && !space.postId" />
  <div
    v-if="space.toast"
    :key="space.toast.id"
    class="toast"
    :class="{ error: space.toast.error }"
    :role="space.toast.error ? 'alert' : 'status'"
  >
    <CircleAlert v-if="space.toast.error" :size="17" /><Check v-else :size="17" /><span>{{
      space.toast.text
    }}</span>
  </div>
</template>
