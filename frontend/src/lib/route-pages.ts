// 相同页面复用导入函数，路由导航与空闲预加载共享浏览器模块缓存。
export const loadHomePage = () => import('../views/FeedView.vue')
export const loadCirclesPage = () => import('../views/CirclesView.vue')
export const loadNotificationsPage = () => import('../views/NotificationsView.vue')
export const loadProfilePage = () => import('../views/ProfileView.vue')
export const loadRelationshipPage = () => import('../views/RelationshipsView.vue')
