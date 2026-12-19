import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { router } from './router'
import './styles/theme.css'
import './style.css'
import './styles/content-organization.css'
import './styles/circle-interactions.css'
import './styles/occasions.css'
import './styles/homepage-personalization.css'
import './styles/accessibility.css'
import './styles/touch.css'
// 业务基础样式集中置于设计系统之前，避免懒加载页面把旧版式重新覆盖回来。
import './styles/announcement-reader.css'
import './styles/capsules.css'
import './styles/checklists.css'
import './styles/circle-organization.css'
import './styles/circle-welcome.css'
import './styles/common-habits.css'
import './styles/file-library.css'
import './styles/filter-select.css'
import './styles/footprints.css'
import './styles/ledger.css'
import './styles/memory-books.css'
import './styles/memory-games.css'
import './styles/memory-journey.css'
import './styles/notification-unread.css'
import './styles/post-detail.css'
import './styles/relationships.css'
import './styles/shared-items.css'
import './styles/social.css'
import './styles/publish-flow.css'
import './styles/gallery-system.css'
import './styles/gallery-navigation.css'
import './styles/gallery-pages.css'
import './styles/gallery-workspaces.css'
import './styles/gallery-responsive.css'
import { waitForAppStyles } from './lib/app-styles'
import { initializePwa } from './lib/pwa'
import { initializeRoutePreloading } from './lib/route-preloading'
import { readAccessibilityPreferences } from './stores/accessibility'

// 在 Vue 挂载前恢复深色模式，避免刷新时先闪过浅色页面。
if (readAccessibilityPreferences().darkMode) {
  document.documentElement.setAttribute('data-between-dark', '')
}
initializePwa()

const app = createApp(App).use(createPinia()).use(router)
const startup = document.getElementById('startup')
const message = document.getElementById('startup-message')
const retry = document.getElementById('startup-retry')
// 网络慢时才显示中性加载提示，不先把默认路由的业务外壳挂到页面上。
const delay = window.setTimeout(() => {
  if (startup) startup.hidden = false
}, 500)
void Promise.all([router.isReady(), waitForAppStyles()]).then(
  () => {
    clearTimeout(delay)
    app.mount('#app')
    document.documentElement.setAttribute('data-between-ready', 'true')
    startup?.remove()
    initializeRoutePreloading(router)
  },
  () => {
    clearTimeout(delay)
    if (startup) startup.hidden = false
    if (message) {
      message.textContent = '页面暂时没有加载完成，请检查网络后重试。'
      message.setAttribute('role', 'alert')
      message.setAttribute('aria-busy', 'false')
    }
    if (retry) retry.hidden = false
  },
)
