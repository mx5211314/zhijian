<script setup lang="ts">
import { ref } from 'vue'
import { KeyRound, LoaderCircle } from '@lucide/vue'
import { useRoute, useRouter } from 'vue-router'
import { api, errorMessage } from '../lib/api'
import { passwordError } from '../lib/auth-validation'
import { normalizeRecoveryCode, recoveryCodeError, recoveryQuery } from '../lib/recovery-validation'
import { useAuthStore } from '../stores/auth'
import { useSpaceStore } from '../stores/space'
import AuthLayout from '../components/AuthLayout.vue'
import PasswordInput from '../components/PasswordInput.vue'
const router = useRouter(),
  route = useRoute(),
  auth = useAuthStore(),
  space = useSpaceStore()
const username = ref(recoveryQuery(route.query.username, undefined).username ?? ''),
  code = ref(''),
  password = ref(''),
  confirmation = ref(''),
  error = ref(''),
  busy = ref(false),
  completed = ref(false)
async function recover() {
  if (busy.value || completed.value) return
  error.value = !username.value.trim()
    ? '请输入账号，不是昵称'
    : recoveryCodeError(code.value) || passwordError(password.value, confirmation.value)
  if (error.value) return
  busy.value = true
  try {
    await api.recover({
      username: username.value.trim(),
      recoveryCode: normalizeRecoveryCode(code.value),
      newPassword: password.value,
      confirmPassword: confirmation.value,
    })
    completed.value = true
    auth.user = null
    space.reset()
    code.value = ''
    password.value = ''
    confirmation.value = ''
    await router.replace({
      path: '/login',
      query: { ...recoveryQuery(username.value, route.query.redirect), changed: '1' },
    })
  } catch (e) {
    error.value = completed.value
      ? '密码已重设成功，但登录页未能打开。请点击下方“回到登录”，使用新密码登录，不要再次使用恢复码。'
      : errorMessage(e)
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <AuthLayout
    ><span class="section-kicker">FIND YOUR WAY BACK</span>
    <h1 class="mt-3">把账号，找回来。</h1>
    <p class="text-[12px] text-[#697f5a] mt-3 mb-6">
      可以通过已验证邮箱或之前保存的恢复码设置新密码。
    </p>
    <RouterLink
      :to="{ path: '/recover/email', query: recoveryQuery(username, route.query.redirect) }"
      class="button button-primary w-full mb-5"
      >用邮箱验证码找回</RouterLink
    >
    <details class="paper-panel p-4 mb-5">
      <summary class="cursor-pointer text-[13px]">没有恢复码，怎么办？</summary>
      <p class="field-hint mt-3">
        如果其他设备仍然登录且记得当前密码，可到“账号安全”生成并离线备份恢复码。
        如果已经验证过邮箱，可以使用上方邮箱找回入口。没有恢复码且未验证邮箱时，无法自动找回。
        昵称、照片或圈子名称不能作为重设密码的验证凭据。
      </p>
    </details>
    <h2 class="text-[14px] mb-4">我有恢复码</h2>
    <form :aria-busy="busy" class="space-y-4" @submit.prevent="recover">
      <label class="field"
        ><span class="field-label">账号</span
        ><input
          class="input"
          v-model="username"
          autocomplete="username"
          required
          maxlength="32"
          :disabled="busy || completed" /></label
      ><label class="field"
        ><span class="field-label">一次性恢复码</span
        ><input
          class="input font-mono"
          v-model="code"
          required
          maxlength="100"
          :disabled="busy || completed"
          spellcheck="false"
          autocapitalize="characters"
          autocomplete="off"
          placeholder="XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX" /></label
      ><PasswordInput
        v-model="password"
        label="新密码"
        autocomplete="new-password"
        :minlength="8"
        :maxlength="60"
        :disabled="busy || completed"
      /><PasswordInput
        v-model="confirmation"
        label="确认新密码"
        autocomplete="new-password"
        :minlength="8"
        :maxlength="60"
        :disabled="busy || completed"
      />
      <p v-if="error" class="error-text" role="alert">{{ error }}</p>
      <button class="button button-primary w-full" type="submit" :disabled="busy || completed">
        <LoaderCircle v-if="busy" :size="15" class="spinner" /><KeyRound
          v-else
          :size="15"
        />重设密码
      </button>
    </form>
    <p class="field-hint mt-5">每条恢复码只能使用一次，重设后所有设备需要重新登录。</p>
    <RouterLink
      :to="{ path: '/login', query: recoveryQuery(username, route.query.redirect) }"
      class="text-link justify-center w-full mt-6"
      >回到登录</RouterLink
    ></AuthLayout
  >
</template>
