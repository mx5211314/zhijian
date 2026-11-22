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
import { api, errorMessage } from '../lib/api'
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
  downloading = ref(false),
  downloadStarted = ref(false),
  loading = ref(false),
  loadError = ref(''),
  busy = ref(false),
  completed = ref(false),
  error = ref('')
onMounted(load)
async function load() {
  if (loading.value) return
  loading.value = true
  loadError.value = ''
  try {
    security.value = await api.security()
  } catch (e) {
    loadError.value = errorMessage(e)
  } finally {
    loading.value = false
  }
}
async function signedOut(changed = false) {
  completed.value = true
  auth.user = null
  space.reset()
  current.value =
    password.value =
    confirmation.value =
    logoutPassword.value =
    codePassword.value =
      ''
  codes.value = []
  modal.value = false
  try {
    await router.replace({ path: '/login', query: changed ? { changed: '1' } : { signedOut: '1' } })
  } catch {
    error.value = changed
      ? '密码已更新成功，请重新打开登录页使用新密码。'
      : '所有设备已退出，请重新打开登录页。'
  }
}
async function change() {
  if (busy.value || completed.value || loading.value || !security.value) return
  error.value = !current.value
    ? '请输入当前密码'
    : passwordError(password.value, confirmation.value)
  if (error.value) return
  busy.value = true
  try {
    await api.changePassword({
      currentPassword: current.value,
      newPassword: password.value,
      confirmPassword: confirmation.value,
    })
    await signedOut(true)
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
async function generate() {
  if (busy.value || loading.value || !security.value || modal.value) return
  error.value = ''
  if (!codePassword.value) {
    error.value = '请输入当前密码'
    return
  }
  if (
    !window.confirm(
      '生成新恢复码后，所有旧恢复码立即失效。新码只展示一次，请准备好离线备份。继续吗？',
    )
  )
    return
  busy.value = true
  try {
    codes.value = await api.recoveryCodes(codePassword.value)
    codePassword.value = ''
    modal.value = true
    copied.value = false
    downloadStarted.value = false
    security.value = { ...security.value!, recoveryCodesRemaining: codes.value.length }
    await load()
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
async function logoutAll() {
  if (busy.value || completed.value || loading.value || !security.value) return
  error.value = ''
  if (!logoutPassword.value) {
    error.value = '请输入当前密码'
    return
  }
  busy.value = true
  try {
    await api.logoutAll(logoutPassword.value)
    await signedOut()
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
  if (downloading.value || !codes.value.length) return
  downloading.value = true
  downloadStarted.value = false
  const body = [
    '之间 · 一次性账号恢复码',
    '账号：' + (security.value?.username ?? ''),
    '请离线保管。每条只能使用一次，重新生成后旧码失效。',
    '',
    ...codes.value,
  ].join(String.fromCharCode(10))
  let url: string | undefined
  try {
    url = URL.createObjectURL(new Blob([body], { type: 'text/plain;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'zhijian-recovery-codes.txt'
    a.click()
    downloadStarted.value = true
  } catch {
    space.message('无法发起下载，请复制恢复码并离线保存。', true)
  } finally {
    if (url) {
      const downloadUrl = url
      setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000)
    }
    downloading.value = false
  }
}
function closeCodes() {
  if (!window.confirm('已离线保存恢复码了吗？关闭后无法再次查看这些明文。')) return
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
  <p v-if="loading" role="status" class="field-hint mb-5">正在读取账号安全信息…</p>
  <div v-if="loadError" class="paper-panel p-4 mb-5">
    <p role="alert" class="error-text">账号安全信息读取失败：{{ loadError }}</p>
    <button type="button" class="button mt-3" :disabled="loading || busy" @click="load">
      重新读取
    </button>
  </div>
  <p v-if="error" role="alert" class="error-text mb-5">{{ error }}</p>
  <template v-if="security">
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
        <PasswordInput
          v-model="current"
          label="当前密码"
          :disabled="busy || loading"
        /><PasswordInput
          v-model="password"
          label="新密码"
          autocomplete="new-password"
          :minlength="8"
          :maxlength="60"
          :disabled="busy || loading"
        /><PasswordInput
          v-model="confirmation"
          label="确认新密码"
          autocomplete="new-password"
          :minlength="8"
          :maxlength="60"
          :disabled="busy || loading"
        />
        <p class="field-hint">更新密码后，包括当前浏览器在内的全部登录都会失效。</p>
        <button type="submit" class="button button-primary" :disabled="busy || loading">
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
      <p v-if="security.recoveryCodesRemaining === 0" role="alert" class="error-text mt-3">
        当前没有可用恢复码。忘记密码时将无法自动找回，请现在生成并离线备份。
      </p>
      <form class="space-y-4 mt-5" @submit.prevent="generate">
        <PasswordInput
          v-model="codePassword"
          label="确认当前密码以生成恢复码"
          :disabled="busy || loading"
        /><button type="submit" class="button" :disabled="busy || loading">
          <LoaderCircle v-if="busy" class="spinner" :size="14" />生成新的恢复码
        </button>
      </form>
    </section>
    <section class="paper-panel p-6">
      <h2 class="flex gap-2 items-center text-[15px]"><LogOut :size="17" />退出所有登录</h2>
      <p class="field-hint mt-3">
        如果在其他设备登录后忘记退出，可以一次性退出所有设备，包括当前浏览器。此操作不会修改密码。
      </p>
      <form class="space-y-4 mt-5" @submit.prevent="logoutAll">
        <PasswordInput
          v-model="logoutPassword"
          label="确认当前密码以退出全部登录"
          :disabled="busy || loading"
        /><button type="submit" class="button button-danger" :disabled="busy || loading">
          退出所有设备
        </button>
      </form>
    </section>
  </template>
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
    <p v-if="downloadStarted" role="status" class="field-hint mt-4">
      已发起下载，请确认浏览器下载完成并妥善保存文件；本站无法确认是否已经保存。
    </p>
    <p class="field-hint mt-4">请勿截图分享。网站不保存明文，之后无法替你查回。</p></BaseModal
  >
</template>
