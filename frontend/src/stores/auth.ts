import { isAxiosError } from 'axios'
import { defineStore } from 'pinia'
import { ref } from 'vue'
import { api, refreshCsrf } from '../lib/api'
import type { AuthConfig, User } from '../types'

export const useAuthStore = defineStore('auth', () => {
  const user = ref<User | null>(null)
  const config = ref<AuthConfig>({ demo: false })
  const initialized = ref(false)
  let initializing: Promise<void> | undefined
  async function initialize(allowDemo = true) {
    if (initialized.value) return
    if (!initializing)
      initializing = (async () => {
        config.value = await api.config()
        await refreshCsrf()
        try {
          user.value = await api.me()
        } catch (error) {
          // 只有明确的未登录响应才降级；断网/服务异常必须允许后续重试。
          if (!isAxiosError(error) || error.response?.status !== 401) throw error
          user.value = null
          // 仅本地 demo 首次自动进入示例账号，生产模式始终要求登录。
          if (allowDemo && config.value.demo && config.value.username && config.value.password)
            user.value = await api.login(config.value.username, config.value.password)
        }
        initialized.value = true
      })().finally(() => {
        initializing = undefined
      })
    return initializing
  }
  async function login(username: string, password: string) {
    user.value = await api.login(username, password)
  }
  async function logout() {
    await api.logout()
    user.value = null
  }
  return { user, config, initialized, initialize, login, logout }
})
