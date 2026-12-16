<script setup lang="ts">
import { nextTick, onMounted, reactive, ref } from 'vue'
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
import { useConfirmationStore } from '../stores/confirmation'
import type { AccountSecurity } from '../types'
import PasswordInput from '../components/PasswordInput.vue'
import BaseModal from '../components/BaseModal.vue'
import EmailSettingsPanel from '../components/EmailSettingsPanel.vue'
import AccountDevicesPanel from '../components/AccountDevicesPanel.vue'
import SecurityEventsPanel from '../components/SecurityEventsPanel.vue'
import AdvancedSecurityPanel from '../components/AdvancedSecurityPanel.vue'
import PageHeader from '../components/PageHeader.vue'
import { copyText } from '../lib/clipboard'
import { useOperationFeedback } from '../composables/use-operation-feedback'
const reportFailure = useOperationFeedback()
const auth = useAuthStore(),
  space = useSpaceStore(),
  router = useRouter()
const dialogs = useConfirmationStore()
type SecurityAction = 'change' | 'codes' | 'logout'
type ErrorField = 'current' | 'password' | 'confirmation' | ''
const feedback = reactive<Record<SecurityAction, { message: string; field: ErrorField }>>({
  change: { message: '', field: '' },
  codes: { message: '', field: '' },
  logout: { message: '', field: '' },
})
const currentField = ref<InstanceType<typeof PasswordInput>>(),
  newPasswordField = ref<InstanceType<typeof PasswordInput>>(),
  confirmationField = ref<InstanceType<typeof PasswordInput>>(),
  codePasswordField = ref<InstanceType<typeof PasswordInput>>(),
  logoutPasswordField = ref<InstanceType<typeof PasswordInput>>()
const changeAlert = ref<HTMLParagraphElement>(),
  codeAlert = ref<HTMLParagraphElement>(),
  logoutAlert = ref<HTMLParagraphElement>(),
  activeAction = ref<SecurityAction>(),
  signedOutChanged = ref(false)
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
function clearFeedback(action: SecurityAction, field?: ErrorField) {
  const previous = feedback[action]
  if (
    !field ||
    !previous.field ||
    previous.field === field ||
    (field === 'password' && previous.field === 'confirmation')
  )
    feedback[action] = { message: '', field: '' }
}
async function focusFeedback(action: SecurityAction) {
  await nextTick()
  const { message, field } = feedback[action]
  if (!message) return
  if (field) {
    const control =
      action === 'codes'
        ? codePasswordField.value
        : action === 'logout'
          ? logoutPasswordField.value
          : field === 'current'
            ? currentField.value
            : field === 'password'
              ? newPasswordField.value
              : confirmationField.value
    control?.focus()
  } else {
    const alert =
      action === 'change'
        ? changeAlert.value
        : action === 'codes'
          ? codeAlert.value
          : logoutAlert.value
    alert?.focus({ preventScroll: true })
    alert?.scrollIntoView({ block: 'center' })
  }
}
function failed(action: SecurityAction, cause: unknown) {
  const message = errorMessage(cause)
  const field: ErrorField =
    message === '当前密码不正确'
      ? 'current'
      : action === 'change' && message === '新密码不能与当前密码相同'
        ? 'password'
        : ''
  feedback[action] = { message, field }
}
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
  signedOutChanged.value = changed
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
  clearFeedback('change')
  const message = !current.value
    ? '请输入当前密码'
    : passwordError(password.value, confirmation.value)
  if (message) {
    feedback.change = {
      message,
      field: !current.value
        ? 'current'
        : passwordError(password.value, password.value)
          ? 'password'
          : 'confirmation',
    }
    await focusFeedback('change')
    return
  }
  busy.value = true
  activeAction.value = 'change'
  try {
    await api.changePassword({
      currentPassword: current.value,
      newPassword: password.value,
      confirmPassword: confirmation.value,
    })
    await signedOut(true)
  } catch (e) {
    failed('change', e)
  } finally {
    busy.value = false
    activeAction.value = undefined
    await focusFeedback('change')
  }
}
async function generate() {
  if (busy.value || completed.value || loading.value || !security.value || modal.value) return
  clearFeedback('codes')
  if (!codePassword.value) {
    feedback.codes = { message: '请输入当前密码', field: 'current' }
    await focusFeedback('codes')
    return
  }
  if (
    !(await dialogs.ask({
      title: '生成新的恢复码？',
      message: '所有旧恢复码会立即失效。新码只展示一次，请准备好离线保存。',
      confirmLabel: '生成新恢复码',
      tone: 'danger',
    }))
  )
    return
  if (busy.value || completed.value || loading.value || !security.value || modal.value) return
  busy.value = true
  activeAction.value = 'codes'
  try {
    codes.value = await api.recoveryCodes(codePassword.value)
    codePassword.value = ''
    modal.value = true
    copied.value = false
    downloadStarted.value = false
    security.value = { ...security.value!, recoveryCodesRemaining: codes.value.length }
    await load()
  } catch (e) {
    failed('codes', e)
  } finally {
    busy.value = false
    activeAction.value = undefined
    await focusFeedback('codes')
  }
}
async function logoutAll() {
  if (busy.value || completed.value || loading.value || !security.value) return
  clearFeedback('logout')
  if (!logoutPassword.value) {
    feedback.logout = { message: '请输入当前密码', field: 'current' }
    await focusFeedback('logout')
    return
  }
  busy.value = true
  activeAction.value = 'logout'
  try {
    await api.logoutAll(logoutPassword.value)
    await signedOut()
  } catch (e) {
    failed('logout', e)
  } finally {
    busy.value = false
    activeAction.value = undefined
    await focusFeedback('logout')
  }
}
async function copy() {
  const report = reportFailure.capture()
  copied.value = false
  try {
    if (await copyText(codes.value.join(String.fromCharCode(10)))) {
      copied.value = true
      reportFailure.clear('重试复制恢复码')
    } else report('浏览器未允许复制；也可使用“下载到本地”保存恢复码。', copy, '重试复制恢复码')
  } catch {
    report('浏览器未允许复制；也可使用“下载到本地”保存恢复码。', copy, '重试复制恢复码')
  }
}
function download() {
  if (downloading.value || !codes.value.length) return false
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
    reportFailure.clear('重试下载恢复码')
  } catch {
    reportFailure('无法发起下载，也可复制恢复码并离线保存。', download, '重试下载恢复码')
  } finally {
    if (url) {
      const downloadUrl = url
      setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000)
    }
    downloading.value = false
  }
}
async function closeCodes() {
  if (!modal.value) return
  if (
    !(await dialogs.ask({
      title: '恢复码已经保存好了？',
      message: '关闭后无法再次查看这组恢复码，请先复制或下载到安全的位置。',
      confirmLabel: '已保存，关闭',
      cancelLabel: '返回保存',
    }))
  )
    return
  codes.value = []
  modal.value = false
}
</script>
<template>
  <section class="gallery-security-page">
  <RouterLink to="/profile" class="workspace-back-link"
    ><ArrowLeft :size="16" />回到我的空间</RouterLink
  >
  <PageHeader eyebrow="安全与隐私" title="账号安全" description="把账号交给自己保管，让朋友之间的小事更安心。" />
  <nav v-if="security && !completed" class="security-section-index" aria-label="安全设置目录">
    <a href="#login-devices-heading">登录设备</a><a href="#advanced-security-heading">登录保护</a><a href="#email-settings-heading">安全邮箱</a><a href="#password-settings-heading">修改密码</a><a href="#recovery-codes-heading">恢复码</a>
  </nav>
  <p :aria-busy="loading" v-if="loading" role="status" class="field-hint mb-5">
    正在读取账号安全信息…
  </p>
  <div v-if="loadError" class="paper-panel p-4 mb-5">
    <p role="alert" class="error-text">账号安全信息读取失败：{{ loadError }}</p>
    <button type="button" class="button mt-3" :disabled="loading || busy" @click="load">
      重新读取
    </button>
  </div>
  <section v-if="completed" class="paper-panel p-6" aria-labelledby="security-completed-heading">
    <h2 id="security-completed-heading" class="flex gap-2 items-center text-[15px]">
      <ShieldCheck :size="17" />{{ signedOutChanged ? '密码已更新' : '所有设备已退出' }}
    </h2>
    <p class="field-hint mt-3" role="status">{{ error || '正在打开登录页…' }}</p>
    <RouterLink
      class="button button-primary mt-4"
      :to="{ path: '/login', query: signedOutChanged ? { changed: '1' } : { signedOut: '1' } }"
      >重新登录</RouterLink
    >
  </section>
  <template v-else-if="security">
    <AccountDevicesPanel />
    <AdvancedSecurityPanel />
    <SecurityEventsPanel />
    <EmailSettingsPanel />
    <section class="paper-panel p-6 mb-5" aria-labelledby="password-settings-heading">
      <h2 id="password-settings-heading" class="flex gap-2 items-center text-[15px]">
        <ShieldCheck :size="17" />登录账号 · {{ security?.username }}
      </h2>
      <p class="field-hint mt-2">
        最近修改密码：{{
          security?.passwordChangedAt ? fullDate(security.passwordChangedAt) : '尚未修改'
        }}
      </p>
      <form :aria-busy="busy || loading" class="mt-5 space-y-4" @submit.prevent="change">
        <PasswordInput
          ref="currentField"
          v-model="current"
          label="当前密码"
          :error="feedback.change.field === 'current' ? feedback.change.message : ''"
          :disabled="busy || loading"
          @update:model-value="clearFeedback('change', 'current')"
        /><PasswordInput
          ref="newPasswordField"
          v-model="password"
          label="新密码"
          autocomplete="new-password"
          :minlength="8"
          :maxlength="60"
          :error="feedback.change.field === 'password' ? feedback.change.message : ''"
          :disabled="busy || loading"
          @update:model-value="clearFeedback('change', 'password')"
        /><PasswordInput
          ref="confirmationField"
          v-model="confirmation"
          label="确认新密码"
          autocomplete="new-password"
          :minlength="8"
          :maxlength="60"
          :error="feedback.change.field === 'confirmation' ? feedback.change.message : ''"
          :disabled="busy || loading"
          @update:model-value="clearFeedback('change', 'confirmation')"
        />
        <p class="field-hint">更新密码后，包括当前浏览器在内的全部登录都会失效。</p>
        <p
          v-if="feedback.change.message && !feedback.change.field"
          ref="changeAlert"
          role="alert"
          tabindex="-1"
          class="error-text"
        >
          {{ feedback.change.message }}
        </p>
        <button type="submit" class="button button-primary" :disabled="busy || loading">
          <LoaderCircle v-if="activeAction === 'change'" class="spinner" :size="14" />{{
            activeAction === 'change' ? '正在更新密码…' : '更新密码并重新登录'
          }}
        </button>
      </form>
    </section>
    <section class="paper-panel p-6 mb-5" aria-labelledby="recovery-codes-heading">
      <h2 id="recovery-codes-heading" class="flex gap-2 items-center text-[15px]">
        <KeyRound :size="17" />一次性恢复码
      </h2>
      <p class="text-[12px] text-[var(--theme-ink)] mt-3 leading-7">
        忘记密码时，用账号和任意一条未使用的恢复码找回。恢复码只展示一次，请离线保存，不要发到圈子或聊天中。
      </p>
      <p class="field-hint mt-2">
        剩余 {{ security?.recoveryCodesRemaining ?? 0 }} 条。重新生成会让旧码立即失效。
      </p>
      <p v-if="security.recoveryCodesRemaining === 0" role="alert" class="error-text mt-3">
        当前没有可用恢复码。建议生成并离线备份，也可以先绑定并验证找回邮箱。
      </p>
      <form :aria-busy="busy || loading" class="space-y-4 mt-5" @submit.prevent="generate">
        <PasswordInput
          ref="codePasswordField"
          v-model="codePassword"
          label="确认当前密码以生成恢复码"
          :error="feedback.codes.field === 'current' ? feedback.codes.message : ''"
          :disabled="busy || loading"
          @update:model-value="clearFeedback('codes', 'current')"
        />
        <p
          v-if="feedback.codes.message && !feedback.codes.field"
          ref="codeAlert"
          role="alert"
          tabindex="-1"
          class="error-text"
        >
          {{ feedback.codes.message }}
        </p>
        <button type="submit" class="button" :disabled="busy || loading">
          <LoaderCircle v-if="activeAction === 'codes'" class="spinner" :size="14" />{{
            activeAction === 'codes' ? '正在生成恢复码…' : '生成新的恢复码'
          }}
        </button>
      </form>
    </section>
    <section class="paper-panel p-6" aria-labelledby="logout-all-heading">
      <h2 id="logout-all-heading" class="flex gap-2 items-center text-[15px]">
        <LogOut :size="17" />退出所有登录
      </h2>
      <p class="field-hint mt-3">
        如果在其他设备登录后忘记退出，可以一次性退出所有设备，包括当前浏览器。此操作不会修改密码。
      </p>
      <form :aria-busy="busy || loading" class="space-y-4 mt-5" @submit.prevent="logoutAll">
        <PasswordInput
          ref="logoutPasswordField"
          v-model="logoutPassword"
          label="确认当前密码以退出全部登录"
          :error="feedback.logout.field === 'current' ? feedback.logout.message : ''"
          :disabled="busy || loading"
          @update:model-value="clearFeedback('logout', 'current')"
        />
        <p
          v-if="feedback.logout.message && !feedback.logout.field"
          ref="logoutAlert"
          role="alert"
          tabindex="-1"
          class="error-text"
        >
          {{ feedback.logout.message }}
        </p>
        <button type="submit" class="button button-danger" :disabled="busy || loading">
          <LoaderCircle v-if="activeAction === 'logout'" class="spinner" :size="14" />{{
            activeAction === 'logout' ? '正在退出所有设备…' : '退出所有设备'
          }}
        </button>
      </form>
    </section>
  </template>
  <BaseModal :open="modal" title="这组恢复码，只展示这一次" @close="closeCodes"
    ><p class="field-hint mb-4">每条均可独立找回账号。请放在只有你能访问的地方。</p>
    <ul class="space-y-2 font-mono text-[12px] bg-[var(--theme-surface-soft)] p-4 rounded-xl break-all">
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
  </section>
</template>
