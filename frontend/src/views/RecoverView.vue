<script setup lang="ts">
import { ref } from 'vue'
import { KeyRound, LoaderCircle } from '@lucide/vue'
import { useRouter } from 'vue-router'
import { api, errorMessage, refreshCsrf } from '../lib/api'
import { passwordError } from '../lib/auth-validation'
import { useAuthStore } from '../stores/auth'
import { useSpaceStore } from '../stores/space'
import AuthLayout from '../components/AuthLayout.vue'
import PasswordInput from '../components/PasswordInput.vue'
const router = useRouter(),
  auth = useAuthStore(),
  space = useSpaceStore()
const username = ref(''),
  code = ref(''),
  password = ref(''),
  confirmation = ref(''),
  error = ref(''),
  busy = ref(false)
async function recover() {
  error.value = passwordError(password.value, confirmation.value)
  if (error.value) return
  busy.value = true
  try {
    await api.recover({
      username: username.value.trim(),
      recoveryCode: code.value.trim(),
      newPassword: password.value,
      confirmPassword: confirmation.value,
    })
    auth.user = null
    space.reset()
    await refreshCsrf()
    await router.replace({ path: '/login', query: { changed: '1' } })
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <AuthLayout
    ><span class="section-kicker">FIND YOUR WAY BACK</span>
    <h1 class="mt-3">把账号，找回来。</h1>
    <p class="text-[12px] text-[#697f5a] mt-3 mb-6">使用你之前保存的一次性恢复码，设置新密码。</p>
    <form class="space-y-4" @submit.prevent="recover">
      <label class="field"
        ><span class="field-label">账号</span
        ><input
          class="input"
          v-model="username"
          autocomplete="username"
          required
          maxlength="32" /></label
      ><label class="field"
        ><span class="field-label">一次性恢复码</span
        ><input
          class="input font-mono"
          v-model="code"
          required
          maxlength="50"
          autocomplete="off"
          placeholder="XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX" /></label
      ><PasswordInput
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
      <p v-if="error" class="error-text" role="alert">{{ error }}</p>
      <button class="button button-primary w-full" type="submit" :disabled="busy">
        <LoaderCircle v-if="busy" :size="15" class="spinner" /><KeyRound
          v-else
          :size="15"
        />重设密码
      </button>
    </form>
    <p class="field-hint mt-5">
      没有恢复码？目前尚未绑定邮件找回服务，请联系网站维护者核验身份。昵称、照片或圈子名称不能用于重设密码。
    </p>
    <RouterLink to="/login" class="text-link justify-center w-full mt-6"
      >回到登录</RouterLink
    ></AuthLayout
  >
</template>
