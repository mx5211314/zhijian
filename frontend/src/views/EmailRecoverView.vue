<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ArrowLeft, LoaderCircle, Mail } from '@lucide/vue'
import { useRoute, useRouter } from 'vue-router'
import { api, errorMessage } from '../lib/api'
import { passwordError } from '../lib/auth-validation'
import { emailError, emailCodeError } from '../lib/email-validation'
import { recoveryQuery } from '../lib/recovery-validation'
import { useAuthStore } from '../stores/auth'
import { useSpaceStore } from '../stores/space'
import { useResendCountdown } from '../composables/use-resend-countdown'
import AuthLayout from '../components/AuthLayout.vue'
import PasswordInput from '../components/PasswordInput.vue'
import PageSteps from '../components/PageSteps.vue'

const route = useRoute(),
  router = useRouter(),
  auth = useAuthStore(),
  space = useSpaceStore()
const username = ref(recoveryQuery(route.query.username, undefined).username ?? '')
const email = ref(''),
  code = ref(''),
  password = ref(''),
  confirmation = ref(''),
  challengeId = ref('')
const enabled = ref(false),
  loading = ref(true),
  busy = ref(false),
  completed = ref(false),
  error = ref(''),
  message = ref('')
const { remaining, start } = useResendCountdown()
onMounted(loadConfig)
async function loadConfig() {
  loading.value = true
  error.value = ''
  try {
    enabled.value = (await api.emailRecoveryConfig()).enabled
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    loading.value = false
  }
}
async function sendCode() {
  if (busy.value || completed.value || remaining.value || !enabled.value) return
  error.value = !username.value.trim() ? '请输入账号，不是昵称' : emailError(email.value)
  if (error.value) return
  busy.value = true
  message.value = ''
  try {
    const result = await api.requestEmailRecovery(
      username.value.trim(),
      email.value.trim().toLowerCase(),
    )
    challengeId.value = result.challengeId
    code.value = ''
    start(result.retryAfterSeconds)
    message.value = result.message
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}
async function reset() {
  if (busy.value || completed.value || !enabled.value) return
  error.value = !challengeId.value
    ? '请先申请邮箱验证码'
    : emailCodeError(code.value) || passwordError(password.value, confirmation.value)
  if (error.value) return
  busy.value = true
  try {
    await api.resetPasswordByEmail({
      challengeId: challengeId.value,
      code: code.value.trim(),
      newPassword: password.value,
      confirmPassword: confirmation.value,
    })
    completed.value = true
    auth.user = null
    space.reset()
    code.value = password.value = confirmation.value = challengeId.value = ''
    await router.replace({
      path: '/login',
      query: { ...recoveryQuery(username.value, route.query.redirect), changed: '1' },
    })
  } catch (cause) {
    error.value = completed.value
      ? '密码已经重设成功。请点击“回到登录”，用新密码登录，不要重复提交。'
      : errorMessage(cause)
  } finally {
    busy.value = false
  }
}
function changeAccount() {
  challengeId.value = code.value = ''
  error.value = message.value = ''
}
</script>

<template>
  <AuthLayout>
    <h1>用邮箱，找回密码。</h1>
    <p class="page-description mt-3 mb-6">填写账号和之前验证过的邮箱，接收一次性验证码。</p>
    <PageSteps
      label="密码找回进度"
      :steps="['填写账号邮箱', '验证邮箱验证码', '重设密码']"
      :current="completed ? 3 : challengeId ? 2 : 1"
    />
    <p :aria-busy="loading" v-if="loading" class="field-hint" role="status">正在检查邮件服务…</p>
    <div v-else-if="!enabled" class="email-service-note mb-5">
      <Mail :size="18" />
      <p>邮件找回暂未启用。你可以使用之前保存的恢复码，不需要邮箱。</p>
      <RouterLink
        :to="{ path: '/recover', query: recoveryQuery(username, route.query.redirect) }"
        class="button mt-4"
        >使用恢复码找回</RouterLink
      >
    </div>
    <form :aria-busy="busy" v-if="enabled" class="space-y-4" @submit.prevent="challengeId ? reset() : sendCode()">
      <label class="field"
        ><span class="field-label">账号</span
        ><input
          v-model="username"
          class="input"
          autocomplete="username"
          maxlength="32"
          required
          :disabled="busy || completed || !!challengeId"
      /></label>
      <label class="field"
        ><span class="field-label">已验证的邮箱</span
        ><input
          v-model="email"
          class="input"
          type="email"
          autocomplete="email"
          maxlength="254"
          required
          placeholder="name@example.com"
          :disabled="busy || completed || !!challengeId"
      /></label>
      <template v-if="challengeId">
        <label class="field"
          ><span class="field-label">邮箱验证码</span
          ><input
            v-model="code"
            class="input email-code-input"
            aria-label="邮箱验证码"
            inputmode="numeric"
            autocomplete="one-time-code"
            maxlength="6"
            pattern="[0-9]{6}"
            required
            :disabled="busy || completed"
            placeholder="6 位数字"
          /><span class="field-hint">10 分钟内有效，重新发送后请使用最新验证码。</span></label
        >
        <PasswordInput
          v-model="password"
          label="新密码"
          autocomplete="new-password"
          :minlength="8"
          :maxlength="60"
          :disabled="busy || completed"
        />
        <PasswordInput
          v-model="confirmation"
          label="确认新密码"
          autocomplete="new-password"
          :minlength="8"
          :maxlength="60"
          :disabled="busy || completed"
        />
      </template>
      <p v-if="message" role="status" class="field-hint">{{ message }}</p>
      <button
        class="button button-primary w-full"
        type="submit"
        :disabled="busy || completed || (!challengeId && !!remaining)"
      >
        <LoaderCircle v-if="busy" :size="15" class="spinner" /><Mail v-else :size="15" />{{
          challengeId ? '验证并重设密码' : remaining ? remaining + ' 秒后可发送' : '发送找回验证码'
        }}
      </button>
      <div v-if="challengeId" class="flex justify-between flex-wrap gap-3">
        <button
          type="button"
          class="text-link min-h-11"
          :disabled="busy || completed || !!remaining"
          @click="sendCode"
        >
          {{ remaining ? remaining + ' 秒后可重发' : '重新发送验证码' }}</button
        ><button
          type="button"
          class="text-link min-h-11"
          :disabled="busy || completed"
          @click="changeAccount"
        >
          更换账号或邮箱
        </button>
      </div>
    </form>
    <p v-if="error" role="alert" class="error-text mt-4">{{ error }}</p>
    <button v-if="error && !enabled" class="button mt-3" :disabled="loading" @click="loadConfig">
      重新检查邮件服务
    </button>
    <p v-if="enabled" class="field-hint mt-5">
      邮箱必须事先在账号安全中验证。重设后所有设备需要重新登录，旧验证码与恢复码失效。
    </p>
    <RouterLink
      :to="{ path: '/login', query: recoveryQuery(username, route.query.redirect) }"
      class="text-link justify-center w-full mt-6"
      ><ArrowLeft :size="13" />回到登录</RouterLink
    >
  </AuthLayout>
</template>
