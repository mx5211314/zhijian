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
import './styles/interface-refinement.css'
import './styles/visual-refinement.css'
import './styles/interaction-polish.css'
import './styles/hierarchy-refinement.css'
import './styles/lightweight-experience.css'
import './styles/focus-feedback.css'
import './styles/content-first.css'
import './styles/notification-readability.css'
import './styles/quick-participation.css'
import './styles/desktop-clarity.css'
import './styles/ui-ux-20261208.css'
import './styles/dark-mode.css'
import './styles/workspaces.css'
import './styles/navigation.css'
import './styles/daily.css'
import './styles/pages.css'
import './styles/auth.css'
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
