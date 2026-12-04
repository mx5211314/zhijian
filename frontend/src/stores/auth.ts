import { isAxiosError } from 'axios'
import { accountRestricted } from '../lib/account-access'
import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { clearLocalWriting, rememberWritingOwner } from '../lib/local-drafts'
import { clearBrowsingMemory } from '../lib/browsing-memory'
import { clearSupportContext } from '../lib/support-context'
import { clearMessageDrafts } from '../lib/message-drafts'
import { api, refreshCsrf } from '../lib/api'
import type { AuthConfig, User } from '../types'

export const useAuthStore = defineStore('auth', () => {
  const user = ref<User | null>(null)
  const config = ref<AuthConfig>({ demo: false })
  const initialized = ref(false)
  const loggingOut = ref(false)
  const contentHidden = ref(false)
  watch(() => user.value?.id, (id, previous) => {
    if (id !== previous) accountRestricted.value = false
    if (previous && previous !== id) { clearBrowsingMemory(); clearSupportContext(); clearMessageDrafts() }
    if (id) rememberWritingOwner(id)
  }, { flush: 'sync' })
  let initializing: Promise<void> | undefined
  let signingOut: Promise<void> | undefined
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
    accountRestricted.value = false
    rememberWritingOwner(user.value.id)
    contentHidden.value = false
  }
  async function logout() {
    if (!signingOut) {
      loggingOut.value = true
      // 退出请求一开始就卸载私密页面；失败也不把旧记录重新摆回屏幕。
      contentHidden.value = true
      clearMessageDrafts()
      clearBrowsingMemory()
      signingOut = (async () => {
        const cleanup = clearLocalWriting()
        await Promise.all([api.logout(), cleanup])
        user.value = null
      })().finally(() => {
        loggingOut.value = false
        signingOut = undefined
      })
    }
    return signingOut
  }
  return { user, config, initialized, loggingOut, contentHidden, initialize, login, logout }
})
