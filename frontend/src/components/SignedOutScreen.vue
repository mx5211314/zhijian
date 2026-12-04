<script setup lang="ts">
import { ref } from 'vue'
import { LoaderCircle, LockKeyhole } from '@lucide/vue'
import { useAuthStore } from '../stores/auth'
import { useSpaceStore } from '../stores/space'
import { useNoticeStore } from '../stores/notice'

const auth = useAuthStore(),
  space = useSpaceStore(),
  notice = useNoticeStore()
const retrying = ref(false)
async function openLogin() {
  if (retrying.value || auth.loggingOut) return
  retrying.value = true
  try {
    if (auth.user) await auth.logout()
    space.reset()
    notice.reset()
    window.location.replace('/login')
  } catch {
    retrying.value = false
  }
}
</script>
<template>
  <main class="signed-out-screen">
    <img
      src="/brand-mark.svg"
      alt="之间"
      width="52"
      height="52"
      style="width: 52px; height: 52px"
    />
    <span class="signed-out-lock"><LockKeyhole :size="25" aria-hidden="true" /></span>
    <h1>
      {{ auth.loggingOut ? '正在退出登录…' : auth.user ? '退出请求还没确认' : '你已退出登录' }}
    </h1>
    <p>
      {{
        auth.loggingOut
          ? '正在安全退出，你的私密内容已经隐藏。'
          : auth.user
          ? '你的私密内容已经从页面隐藏。网络恢复后可以重试退出。'
          : '你的私密记录已经隐藏，只有重新登录后才能查看。'
      }}
    </p>
    <button
      class="button button-primary"
      type="button"
      :disabled="auth.loggingOut || retrying"
      @click="openLogin"
    >
      <LoaderCircle v-if="auth.loggingOut || retrying" :size="17" class="spinner" />{{
        auth.loggingOut ? '正在退出…' : auth.user ? '重试退出' : '返回登录'
      }}
    </button>
  </main>
</template>
