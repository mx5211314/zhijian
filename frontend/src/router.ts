import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from './stores/auth'

export const router = createRouter({
  history: createWebHistory(),
  scrollBehavior: () => ({ top: 0 }),
  routes: [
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
    {
      path: '/register',
      component: () => import('./views/RegisterView.vue'),
      meta: { title: '注册账号', public: true },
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
    { path: '/', component: () => import('./views/FeedView.vue'), meta: { title: '我们的日常' } },
    {
      path: '/circles',
      component: () => import('./views/CirclesView.vue'),
      meta: { title: '我的圈子' },
    },
    {
      path: '/circles/:id',
      component: () => import('./views/CircleView.vue'),
      meta: { title: '圈子里的我们' },
    },
    {
      path: '/memories',
      component: () => import('./views/FeedView.vue'),
      meta: { title: '共同回忆' },
    },
    {
      path: '/saved',
      component: () => import('./views/FeedView.vue'),
      meta: { title: '我的收藏' },
    },
    {
      path: '/notifications',
      component: () => import('./views/NotificationsView.vue'),
      meta: { title: '消息与回应' },
    },
    {
      path: '/profile',
      component: () => import('./views/ProfileView.vue'),
      meta: { title: '我的空间' },
    },
    {
      path: '/login',
      component: () => import('./views/LoginView.vue'),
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
router.beforeEach(async (to) => {
  const auth = useAuthStore()
  try {
    await auth.initialize(to.meta.public !== true)
  } catch {
    if (!to.meta.public && to.path !== '/login')
      return { path: '/login', query: { redirect: to.fullPath } }
  }
  if (!to.meta.public && !auth.user) return { path: '/login', query: { redirect: to.fullPath } }
  document.title = (to.meta.title ?? '朋友的分享空间') + ' · 之间'
})
