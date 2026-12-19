import { createRouter, createWebHistory, loadRouteLocation } from 'vue-router'
import { accountRestricted } from './lib/account-access'
import { useAuthStore } from './stores/auth'
import LoginView from './views/LoginView.vue'
import { loadHomePage, loadCirclesPage, loadNotificationsPage, loadProfilePage, loadRelationshipPage } from './lib/route-pages'
import { writingOwner } from './lib/local-drafts'
import { allowEditorNavigation } from './lib/unsaved-changes'
import { useConfirmationStore } from './stores/confirmation'
import { notificationBackground } from './lib/notification-navigation'
import { readBrowsingEntry } from './lib/browsing-memory'
import { rememberSupportNavigation } from './lib/support-context'
import { businessActivityEnabled } from './lib/business-activity'

export const router = createRouter({
  history: createWebHistory(),
  scrollBehavior: (to, from, savedPosition) => {
    if ((to.query.notification !== undefined || from.query.notification !== undefined) &&
      notificationBackground(to.fullPath) === notificationBackground(from.fullPath)) return false
    if (to.path === from.path) return false
    const tab = typeof to.query.tab === 'string' ? to.query.tab : 'all'
    const key = to.path === '/memories/timeline' ? 'memory-timeline'
      : ['/', '/memories', '/saved'].includes(to.path) ? 'feed:' + to.path
        : /^\/circles\/\d+$/.test(to.path) ? (tab === 'photos' ? 'album:' + to.params.id : 'circle:' + to.params.id + ':' + tab) : ''
    if (key && readBrowsingEntry(key)) return false
    return savedPosition ?? { top: 0 }
  },
  routes: [
    { path: '/tools', component: () => import('./views/ToolsView.vue'), meta: { title: '全部工具' } },
    { path: '/data-migration', component: () => import('./views/DataMigrationView.vue'), meta: { title: '批量导入与迁移' } },
    { path: '/preservation', component: () => import('./views/PreservationView.vue'), meta: { title: '长期保存模式' } },
    { path: '/relationships/shared/:id', component: loadRelationshipPage, meta: { title: '朋友分享的关系记忆' } },
    { path: '/relationships/:id?', component: loadRelationshipPage, meta: { title: '关系档案' } },
    { path: '/circles/:id/habits', component: () => import('./views/CommonHabitsView.vue'), meta: { title: '共同习惯' } },
    { path: '/help/:slug?', component: () => import('./views/HelpCenterView.vue'), meta: { title: '帮助中心', public: true } },
    { path: '/admin/help', component: () => import('./views/AdminHelpView.vue'), meta: { title: '帮助文档管理', admin: true } },
    { path: '/admin/operations', component: () => import('./views/AdminOperationsView.vue'), meta: { title: '站长运维面板', admin: true } },
    { path: '/circles/:id/memory-calls/:callId?', component: () => import('./views/MemoryCallsView.vue'), meta: { title: '回忆征集' } },
    { path: '/circles/:id/memory-games/:gameId?', component: () => import('./views/MemoryGamesView.vue'), meta: { title: '回忆小游戏' } },
    { path: '/feedback', component: () => import('./views/FeedbackView.vue'), meta: { title: '意见反馈' } },
    { path: '/circle-todos', component: () => import('./views/CircleTodosView.vue'), meta: { title: '圈子待办中心' } },
    { path: '/admin/feedback', component: () => import('./views/AdminFeedbackView.vue'), meta: { title: '反馈管理', admin: true } },
    { path: '/circles/:id/welcome', component: () => import('./views/CircleWelcomeView.vue'), meta: { title: '圈子新人欢迎页' } },
    { path: '/capsules', component: () => import('./views/TimeCapsulesView.vue'), meta: { title: '时间胶囊' } },
    { path: '/messages', component: () => import('./views/MessagesView.vue'), meta: { title: '私信' } },
    { path: '/messages/:id', component: () => import('./views/MessagesView.vue'), meta: { title: '私信' } },
    { path: '/discover', component: () => import('./views/DiscoverView.vue'), meta: { title: '去发现' } },
    { path: '/discover/authors/:key', component: () => import('./views/DiscoverView.vue'), meta: { title: '作者的公开空间' } },
    {
      path: '/memory-books',
      component: () => import('./views/MemoryBooksView.vue'),
      meta: { title: '回顾与回忆册' },
    },
    {
      path: '/data-export',
      component: () => import('./views/PersonalExportView.vue'),
      meta: { title: '个人数据导出' },
    },
    { path: '/offline', component: () => import('./views/OfflineWritingView.vue'), meta: { title: '本机写作', public: true } },
    {
      path: '/join-requests',
      component: () => import('./views/JoinRequestsView.vue'),
      meta: { title: '我的入圈申请' },
    },
    {
      path: '/circles/:id/requests',
      component: () => import('./views/JoinRequestsView.vue'),
      meta: { title: '入圈申请' },
    },
    {
      path: '/admin',
      component: () => import('./views/AdminView.vue'),
      meta: { title: '站点管理', admin: true },
    },
    {
      path: '/privacy',
      component: () => import('./views/PolicyView.vue'),
      meta: { title: '隐私说明', public: true },
    },
    {
      path: '/terms',
      component: () => import('./views/PolicyView.vue'),
      meta: { title: '使用约定', public: true },
    },
    {
      path: '/share/:token',
      component: () => import('./views/PublicShareView.vue'),
      meta: { title: '朋友分享的日常', public: true },
    },
    {
      path: '/drafts',
      component: () => import('./views/DraftsView.vue'),
      meta: { title: '我的草稿' },
    },
    { path: '/draft-collaborations', component: () => import('./views/DraftCollaborationsView.vue'), meta: { title: '共同回忆协作' } },
    { path: '/draft-collaborations/:id', component: () => import('./views/DraftCollaborationView.vue'), meta: { title: '共同回忆协作' } },
    {
      path: '/register',
      component: () => import('./views/RegisterView.vue'),
      meta: { title: '注册账号', public: true },
    },
    {
      path: '/recover/email',
      component: () => import('./views/EmailRecoverView.vue'),
      meta: { title: '邮箱找回密码', public: true },
    },
    {
      path: '/recover',
      component: () => import('./views/RecoverView.vue'),
      meta: { title: '找回账号', public: true },
    },
    {
      path: '/security',
      component: () => import('./views/SecurityView.vue'),
      meta: { title: '账号安全' },
    },
    {
      path: '/community-safety',
      component: () => import('./views/CommunitySafetyView.vue'),
      meta: { title: '社区安全' },
    },
    { path: '/', component: loadHomePage, meta: { title: '我们的日常' } },
    {
      path: '/circles',
      component: loadCirclesPage,
      meta: { title: '我的圈子' },
    },
    {
      path: '/circles/:id',
      component: () => import('./views/CircleView.vue'),
      meta: { title: '圈子里的我们' },
    },
    {
      path: '/memories/timeline',
      component: () => import('./views/MemoryTimelineView.vue'),
      meta: { title: '回忆时间轴' },
    },
    {
      path: '/memories',
      component: loadHomePage,
      meta: { title: '共同回忆' },
    },
    {
      path: '/saved',
      component: loadHomePage,
      meta: { title: '我的收藏' },
    },
    {
      path: '/notifications',
      component: loadNotificationsPage,
      meta: { title: '通知中心' },
    },
    {
      path: '/profile',
      component: loadProfilePage,
      meta: { title: '我的空间' },
    },
    {
      path: '/mood-journals',
      component: () => import('./views/MoodJournalView.vue'),
      meta: { title: '心情与生活手记' },
    },
    {
      path: '/trash',
      component: () => import('./views/RecordTrashView.vue'),
      meta: { title: '删除回收站' },
    },
    {
      path: '/login',
      component: LoginView,
      meta: { title: '欢迎来到之间', public: true },
    },
    {
      path: '/invite/:token',
      component: () => import('./views/InviteView.vue'),
      meta: { title: '朋友的邀请', public: true },
    },
    {
      path: '/:pathMatch(.*)*',
      component: () => import('./views/NotFoundView.vue'),
      meta: { title: '迷路了', public: true },
    },
  ],
})
router.onError(() => {
  window.dispatchEvent(new Event('between:route-load-error'))
})
router.afterEach((to, from, failure) => {
  if (failure) return
  businessActivityEnabled.value = to.meta.public !== true && to.path !== '/preservation' && to.path !== '/offline'
  rememberSupportNavigation(to.path, from.matched.length ? from.path : '')
})
router.beforeEach(async (to, from) => {
  // 服务端已确认受限时优先进入恢复入口，不能被未保存编辑拦住隐私清理。
  if (accountRestricted.value && !to.meta.public && to.path !== '/preservation') return '/preservation'
  const openingRestrictedSettings = accountRestricted.value && to.path === '/preservation'
  if (!openingRestrictedSettings && !(await allowEditorNavigation((options) => useConfirmationStore().ask(options)))) return false
  const auth = useAuthStore()
  if (!navigator.onLine && writingOwner()) {
    if (to.path === '/offline') { document.title = '本机写作 · 之间'; return }
    if (to.meta.public !== true || to.path === '/login') return '/offline'
  }
  try {
    // 分享二维码打开的是受保护的回忆册页面；即使在本地 demo 模式，也必须先显式登录。
    const allowDemo = to.meta.public !== true && !(to.path === '/memory-books' && typeof to.query.book === 'string')
    await auth.initialize(allowDemo)
  } catch {
    if (!navigator.onLine && writingOwner() && to.path !== '/offline') return '/offline'
    if (!to.meta.public && to.path !== '/login')
      return { path: '/login', query: { redirect: to.fullPath } }
  }
  if (!to.meta.public && !auth.user) return { path: '/login', query: { redirect: to.fullPath } }
  // 只预取页面代码，不挂载页面；需要状态校验的入口仍可并行下载模块。
  if (auth.user && !to.meta.public && to.path !== '/preservation' && !to.meta.admin)
    void loadRouteLocation(to).catch(() => { /* 实际导航仍负责报告模块加载失败并允许重试。 */ })
  // 已打开的业务页内部跳转不再额外串行请求；每个内容 API 仍实时经过后端权限过滤器。
  const internalNavigation = from.matched.length > 0 && !from.meta.public &&
    !['/preservation', '/offline'].includes(from.path) && !auth.contentHidden
  if (auth.user && !to.meta.public && to.path !== '/preservation' && (!internalNavigation || to.meta.admin)) {
    const { api } = await import('./lib/api')
    const status = await api.preservationStatus()
    accountRestricted.value = status.state !== 'ACTIVE'
    if (accountRestricted.value) return '/preservation'
  }
  if (to.meta.admin) {
    try {
      const { api } = await import('./lib/api')
      if (!(await api.adminCapabilities()).canManage)
        return { path: '/profile', query: { adminDenied: '1' } }
    } catch {
      return { path: '/profile', query: { adminUnavailable: '1' } }
    }
  }
  document.title = (to.meta.title ?? '朋友的分享空间') + ' · 之间'
})
