import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { router } from './router'
import './style.css'

const app = createApp(App).use(createPinia()).use(router)
const startup = document.getElementById('startup')
const message = document.getElementById('startup-message')
const retry = document.getElementById('startup-retry')
// 网络慢时才显示中性加载提示，不先把默认路由的业务外壳挂到页面上。
const delay = window.setTimeout(() => {
  if (startup) startup.hidden = false
}, 500)
void router.isReady().then(
  () => {
    clearTimeout(delay)
    app.mount('#app')
    startup?.remove()
  },
  () => {
    clearTimeout(delay)
    if (startup) startup.hidden = false
    if (message) message.textContent = '页面暂时没有加载完成，请检查网络后重试。'
    if (retry) retry.hidden = false
  },
)
