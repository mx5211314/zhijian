<script setup lang="ts">
import { ref } from 'vue'
import { ArrowRight, LoaderCircle, LockKeyhole } from '@lucide/vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { errorMessage, refreshCsrf } from '../lib/api'
import { loginRedirect } from '../lib/auth-validation'
import { recoveryQuery } from '../lib/recovery-validation'
import AuthLayout from '../components/AuthLayout.vue'
import PasswordInput from '../components/PasswordInput.vue'
const auth = useAuthStore(),
  route = useRoute(),
  router = useRouter()
const username = ref(recoveryQuery(route.query.username, undefined).username ?? ''),
  password = ref(''),
  error = ref(''),
  busy = ref(false)
async function login(demo = false) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    if (!auth.initialized) await auth.initialize(false)
    else await refreshCsrf()
    await auth.login(
      demo ? (auth.config.username ?? '') : username.value.trim(),
      demo ? (auth.config.password ?? '') : password.value,
    )
    await router.replace(loginRedirect(route.query.redirect))
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <AuthLayout
    ><span class="section-kicker">GOOD TO SEE YOU AGAIN</span>
    <h1 class="mt-3">好久不见，欢迎回来。</h1>
    <p class="text-[12px] text-[#56684a] mt-3 mb-8">朋友们留下的小事，在这里等你。</p>
    <p
      v-if="route.query.changed === '1'"
      role="status"
      class="rounded-lg bg-[#e9f0df] text-[#4b683d] p-3 text-[12px] mb-5"
    >
      密码已更新，请用新密码重新登录。
    </p>
    <p v-if="route.query.signedOut === '1'" role="status" class="field-hint mb-5">
      已退出所有设备，密码未改变；请重新登录。
    </p>
    <p v-if="route.query.expired === '1'" role="status" class="field-hint mb-5">
      登录已过期，请重新登录，随后返回刚才的页面。
    </p>
    <form class="space-y-5" @submit.prevent="login()">
      <label class="field"
        ><span class="field-label">账号</span
        ><input
          v-model="username"
          class="input"
          required
          autocomplete="username"
          placeholder="你的账号"
          maxlength="32"
          :disabled="busy" /></label
      ><PasswordInput v-model="password" label="密码" placeholder="输入密码" :disabled="busy" />
      <div class="flex justify-end">
        <RouterLink
          :to="{ path: '/recover', query: recoveryQuery(username, route.query.redirect) }"
          class="text-link"
          >忘记密码？</RouterLink
        >
      </div>
      <p v-if="error" class="error-text" role="alert">{{ error }}</p>
      <button type="submit" class="button button-primary w-full" :disabled="busy">
        <LoaderCircle v-if="busy" :size="15" class="spinner" />{{
          busy ? '正在登录…' : '走进我们的空间'
        }}<ArrowRight v-if="!busy" :size="14" />
      </button>
    </form>
    <button
      v-if="auth.config.demo"
      class="button w-full mt-3"
      :disabled="busy"
      @click="login(true)"
    >
      用示例账号体验
    </button>
    <p class="text-[12px] text-[#56684a] text-center mt-6">
      第一次来？<RouterLink to="/register" class="text-[#3f683a] underline underline-offset-4">{{
        auth.config.registrationMode === 'INVITE_ONLY' ? '通过朋友邀请注册' : '注册账号'
      }}</RouterLink>
    </p>
    <div class="flex gap-2 items-start mt-8 text-[11px] text-[#56684a]">
      <LockKeyhole :size="13" class="shrink-0 mt-0.5" />
      <p>
        {{
          auth.config.registrationMode === 'INVITE_ONLY'
            ? '当前通过朋友邀请注册。'
            : '没有账号？先注册一个自己的空间。'
        }}<br />圈子的故事仍只对圈内朋友可见。
      </p>
    </div></AuthLayout
  >
</template>
