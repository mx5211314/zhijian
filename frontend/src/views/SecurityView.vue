<script setup lang="ts">
import { onMounted, ref } from 'vue'
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  KeyRound,
  LoaderCircle,
  LogOut,
  ShieldCheck,
} from '@lucide/vue'
import { useRouter } from 'vue-router'
import { api, errorMessage, refreshCsrf } from '../lib/api'
import { passwordError } from '../lib/auth-validation'
import { fullDate } from '../lib/format'
import { useAuthStore } from '../stores/auth'
import { useSpaceStore } from '../stores/space'
import type { AccountSecurity } from '../types'
import PasswordInput from '../components/PasswordInput.vue'
import BaseModal from '../components/BaseModal.vue'
import { copyText } from '../lib/clipboard'
const auth = useAuthStore(),
  space = useSpaceStore(),
  router = useRouter()
const security = ref<AccountSecurity>(),
  current = ref(''),
  password = ref(''),
  confirmation = ref(''),
  codePassword = ref(''),
  logoutPassword = ref(''),
  codes = ref<string[]>([]),
  modal = ref(false),
  copied = ref(false),
  busy = ref(false),
  error = ref('')
onMounted(async () => {
  try {
    security.value = await api.security()
  } catch (e) {
    error.value = errorMessage(e)
  }
})
async function signedOut() {
  auth.user = null
  space.reset()
  await refreshCsrf()
  await router.replace({ path: '/login', query: { changed: '1' } })
}
async function change() {
  error.value = passwordError(password.value, confirmation.value)
  if (error.value) return
  busy.value = true
  try {
    await api.changePassword({
      currentPassword: current.value,
      newPassword: password.value,
      confirmPassword: confirmation.value,
    })
    await signedOut()
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
async function generate() {
  busy.value = true
  error.value = ''
  try {
    codes.value = await api.recoveryCodes(codePassword.value)
    codePassword.value = ''
    modal.value = true
    copied.value = false
    security.value = await api.security()
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
async function logoutAll() {
  busy.value = true
  error.value = ''
  try {
    await api.logoutAll(logoutPassword.value)
    auth.user = null
    space.reset()
    await refreshCsrf()
    await router.replace('/login')
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
async function copy() {
  copied.value = false
  try {
    if (await copyText(codes.value.join(String.fromCharCode(10)))) copied.value = true
    else space.message('浏览器未允许复制；为安全起见，请使用“下载到本地”保存恢复码。', true)
  } catch {
    space.message('浏览器未允许复制；为安全起见，请使用“下载到本地”保存恢复码。', true)
  }
}
function download() {
  const body = [
    '之间 · 一次性账号恢复码',
    '账号：' + (security.value?.username ?? ''),
    '请离线保管。每条只能使用一次，重新生成后旧码失效。',
    '',
    ...codes.value,
  ].join(String.fromCharCode(10))
  const url = URL.createObjectURL(new Blob([body], { type: 'text/plain;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = 'zhijian-recovery-codes.txt'
  a.click()
  URL.revokeObjectURL(url)
}
function closeCodes() {
  if (!confirm('已离线保存恢复码了吗？关闭后无法再次查看这些明文。')) return
  codes.value = []
  modal.value = false
}
</script>
<template>
  <RouterLink to="/profile" class="text-link mb-5"><ArrowLeft :size="13" />回到我的空间</RouterLink>
  <header class="mb-6">
    <div class="section-kicker">KEEP YOUR SPACE SAFE</div>
    <h1 class="page-title mt-3">账号安全</h1>
    <p class="page-description">把账号交给自己保管，让朋友之间的小事更安心。</p>
  </header>
  <p v-if="error" role="alert" class="error-text mb-5">{{ error }}</p>
  <section class="paper-panel p-6 mb-5">
    <h2 class="flex gap-2 items-center text-[15px]">
      <ShieldCheck :size="17" />登录账号 · {{ security?.username }}
    </h2>
    <p class="field-hint mt-2">
      最近修改密码：{{
        security?.passwordChangedAt ? fullDate(security.passwordChangedAt) : '尚未修改'
      }}
    </p>
    <form class="mt-5 space-y-4" @submit.prevent="change">
      <PasswordInput v-model="current" label="当前密码" /><PasswordInput
        v-model="password"
        label="新密码"
        autocomplete="new-password"
        :minlength="8"
        :maxlength="60"
      /><PasswordInput
        v-model="confirmation"
        label="确认新密码"
        autocomplete="new-password"
        :minlength="8"
        :maxlength="60"
      />
      <p class="field-hint">更新密码后，包括当前浏览器在内的全部登录都会失效。</p>
      <button type="submit" class="button button-primary" :disabled="busy">
        <LoaderCircle v-if="busy" class="spinner" :size="14" />更新密码并重新登录
      </button>
    </form>
  </section>
  <section class="paper-panel p-6 mb-5">
    <h2 class="flex gap-2 items-center text-[15px]"><KeyRound :size="17" />一次性恢复码</h2>
    <p class="text-[12px] text-[#697d5a] mt-3 leading-7">
      忘记密码时，用账号和任意一条未使用的恢复码找回。恢复码只展示一次，请离线保存，不要发到圈子或聊天中。
    </p>
    <p class="field-hint mt-2">
      剩余 {{ security?.recoveryCodesRemaining ?? 0 }} 条。重新生成会让旧码立即失效。
    </p>
    <form class="space-y-4 mt-5" @submit.prevent="generate">
      <PasswordInput v-model="codePassword" label="确认当前密码以生成恢复码" /><button
        type="submit"
        class="button"
        :disabled="busy"
      >
        <LoaderCircle v-if="busy" class="spinner" :size="14" />生成新的恢复码
      </button>
    </form>
  </section>
  <section class="paper-panel p-6">
    <h2 class="flex gap-2 items-center text-[15px]"><LogOut :size="17" />退出所有登录</h2>
    <p class="field-hint mt-3">如果在其他设备登录后忘记退出，可以一次性使所有旧 Session 失效。</p>
    <form class="space-y-4 mt-5" @submit.prevent="logoutAll">
      <PasswordInput v-model="logoutPassword" label="确认当前密码以退出全部登录" /><button
        type="submit"
        class="button button-danger"
        :disabled="busy"
      >
        退出所有设备
      </button>
    </form>
  </section>
  <BaseModal :open="modal" title="这组恢复码，只展示这一次" @close="closeCodes"
    ><p class="field-hint mb-4">每条均可独立找回账号。请放在只有你能访问的地方。</p>
    <ul class="space-y-2 font-mono text-[12px] bg-[#eff3e7] p-4 rounded-xl break-all">
      <li v-for="code in codes" :key="code">{{ code }}</li>
    </ul>
    <div class="flex gap-3 mt-5 flex-wrap">
      <button class="button" @click="copy">
        <Check v-if="copied" :size="14" /><Copy v-else :size="14" />{{
          copied ? '已复制' : '复制恢复码'
        }}</button
      ><button class="button button-primary" @click="download">
        <Download :size="14" />下载到本地
      </button>
    </div>
    <p class="field-hint mt-4">请勿截图分享。网站不保存明文，之后无法替你查回。</p></BaseModal
  >
</template>
