<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { Check, LoaderCircle, Mail, ShieldCheck } from '@lucide/vue'
import { api, errorMessage } from '../lib/api'
import { emailCodeError, emailError } from '../lib/email-validation'
import { useResendCountdown } from '../composables/use-resend-countdown'
import { useConfirmationStore } from '../stores/confirmation'
import type { EmailSettings } from '../types'
import PasswordInput from './PasswordInput.vue'

const settings = ref<EmailSettings>()
const email = ref(''),
  password = ref(''),
  code = ref(''),
  challengeId = ref('')
const busy = ref(false),
  loading = ref(false),
  error = ref(''),
  message = ref('')
const countdown = useResendCountdown()
const { remaining } = countdown
const confirmation = useConfirmationStore()
const managing = ref(false)
onMounted(load)
async function load() {
  if (loading.value) return
  loading.value = true
  error.value = ''
  try {
    settings.value = await api.emailSettings()
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    loading.value = false
  }
}
async function send() {
  if (busy.value || remaining.value || !settings.value?.enabled) return
  error.value = emailError(email.value) || (!password.value ? '请输入当前密码' : '')
  if (error.value) return
  busy.value = true
  message.value = ''
  try {
    const result = await api.requestEmailBinding(email.value.trim().toLowerCase(), password.value)
    challengeId.value = result.challengeId
    code.value = ''
    countdown.start(result.retryAfterSeconds)
    message.value = result.message
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}
async function verify() {
  if (busy.value || !challengeId.value) return
  error.value = emailCodeError(code.value) || (!password.value ? '请输入当前密码' : '')
  if (error.value) return
  busy.value = true
  try {
    settings.value = await api.verifyEmailBinding(
      challengeId.value,
      code.value.trim(),
      password.value,
    )
    challengeId.value = code.value = password.value = email.value = ''
    managing.value = false
    message.value = '邮箱已验证，可以用它找回密码。'
    window.dispatchEvent(new Event('between:security-updated'))
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}
async function unbind() {
  if (busy.value || !settings.value?.bound) return
  error.value = !password.value ? '请填写当前密码后再解除绑定' : ''
  if (error.value) return
  if (
    !(await confirmation.ask({
      title: '解除找回邮箱？',
      message: '解除后不能再通过这个邮箱找回密码。请确认已经保存恢复码。',
      confirmLabel: '解除绑定',
      tone: 'danger',
    }))
  )
    return
  if (busy.value) return
  busy.value = true
  try {
    settings.value = await api.unbindEmail(password.value)
    challengeId.value = code.value = password.value = ''
    managing.value = false
    message.value = '已解除邮箱绑定。'
    window.dispatchEvent(new Event('between:security-updated'))
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}
function changeAddress() {
  challengeId.value = code.value = ''
  message.value = error.value = ''
}
function manage() {
  if (busy.value) return
  managing.value = !managing.value
  challengeId.value = code.value = password.value = email.value = ''
  message.value = error.value = ''
}
</script>

<template>
  <section class="paper-panel p-6 mb-5" aria-labelledby="email-settings-heading">
    <h2 id="email-settings-heading" class="flex gap-2 items-center text-[15px]">
      <Mail :size="17" />找回邮箱
    </h2>
    <p class="field-hint mt-3">
      验证你常用的邮箱，忘记密码时就能接收一次性验证码。邮箱不会展示给圈友。
      更换邮箱需要重新验证，验证完成前仍保留原来的找回邮箱。
    </p>
    <p :aria-busy="loading" v-if="loading" class="field-hint mt-4" role="status">正在读取邮箱状态…</p>
    <div v-if="settings?.bound" class="email-bound-state mt-4">
      <ShieldCheck :size="17" /><strong>{{ settings.emailHint }}</strong
      ><span>已验证</span>
    </div>
    <button
      v-if="settings?.bound && settings.enabled"
      type="button"
      class="button mt-4"
      :disabled="busy"
      :aria-expanded="managing"
      @click="manage"
    >
      {{ managing ? '收起邮箱管理' : '管理找回邮箱' }}
    </button>
    <p v-else-if="settings" class="field-hint mt-4">你还没有绑定找回邮箱。</p>
    <div v-if="settings && !settings.enabled" class="email-service-note mt-4">
      <p>邮件验证服务暂未启用，暂时不能绑定或申请验证码。已保存的恢复码仍可使用。</p>
    </div>
    <form :aria-busy="busy"
      v-if="settings?.enabled && (!settings.bound || managing)"
      class="space-y-4 mt-5"
      @submit.prevent="challengeId ? verify() : send()"
    >
      <label class="field"
        ><span class="field-label">{{ settings.bound ? '绑定新的邮箱' : '常用邮箱' }}</span>
        <input
          v-model="email"
          class="input"
          type="email"
          maxlength="254"
          autocomplete="email"
          placeholder="name@example.com"
          :disabled="busy || !!challengeId"
          :required="!challengeId"
        />
      </label>
      <PasswordInput v-model="password" label="确认当前密码以管理邮箱" :disabled="busy" />
      <label v-if="challengeId" class="field"
        ><span class="field-label">邮箱验证码</span>
        <input
          v-model="code"
          class="input email-code-input"
          aria-label="邮箱验证码"
          inputmode="numeric"
          autocomplete="one-time-code"
          maxlength="6"
          pattern="[0-9]{6}"
          required
          :disabled="busy"
          placeholder="6 位数字"
        />
        <span class="field-hint">10 分钟内有效，仅本次邮箱绑定可用。</span>
      </label>
      <div class="flex flex-wrap gap-3 items-center">
        <button
          class="button button-primary"
          type="submit"
          :disabled="busy || (!challengeId && !!remaining)"
        >
          <LoaderCircle v-if="busy" :size="14" class="spinner" /><Check
            v-else-if="challengeId"
            :size="14"
          />{{
            challengeId
              ? '验证并绑定邮箱'
              : remaining
                ? remaining + ' 秒后可发送'
                : '发送绑定验证码'
          }}
        </button>
        <button
          v-if="challengeId"
          type="button"
          class="text-link min-h-11"
          :disabled="busy || !!remaining"
          @click="send"
        >
          {{ remaining ? remaining + ' 秒后可重发' : '重新发送' }}
        </button>
        <button
          v-if="challengeId"
          type="button"
          class="text-link min-h-11"
          :disabled="busy"
          @click="changeAddress"
        >
          更换邮箱
        </button>
        <button
          v-if="settings.bound"
          type="button"
          class="text-link min-h-11"
          :disabled="busy"
          @click="unbind"
        >
          解除绑定
        </button>
      </div>
    </form>
    <p v-if="error" role="alert" class="error-text mt-4">{{ error }}</p>
    <button v-if="error && !settings" class="button mt-3" :disabled="loading" @click="load">
      重新读取邮箱状态
    </button>
    <p v-if="message" role="status" class="field-hint mt-4">{{ message }}</p>
  </section>
</template>
