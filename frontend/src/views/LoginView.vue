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
import { isAxiosError } from 'axios'
import { advancedSecurity, passkeyError, passkeySupported } from '../lib/advanced-security'
const auth = useAuthStore(),
  route = useRoute(),
  router = useRouter()
const username = ref(recoveryQuery(route.query.username, undefined).username ?? ''),
  password = ref(''),
  error = ref(''),
  busy = ref(false)
const secondStep = ref(false),
  code = ref(''),
  trustDevice = ref(false)
const supported = passkeySupported()
async function completeLogin(kind: 'code' | 'passkey') {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await refreshCsrf()
    auth.user =
      kind === 'code'
        ? await advancedSecurity.verify(code.value, trustDevice.value)
        : await advancedSecurity.loginPasskey()
    auth.contentHidden = false
    password.value = code.value = ''
    await router.replace(loginRedirect(route.query.redirect))
  } catch (cause) {
    error.value = passkeyError(cause) ?? errorMessage(cause)
  } finally {
    busy.value = false
  }
}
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
    if (isAxiosError(e) && e.response?.data?.code === 'TWO_FACTOR_REQUIRED') {
      secondStep.value = true
      password.value = ''
      await refreshCsrf()
    } else error.value = errorMessage(e)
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
    <form v-if="!secondStep" :aria-busy="busy" class="space-y-5" @submit.prevent="login()">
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
      <button type="submit" class="button button-primary w-full" :disabled="busy">
        <LoaderCircle v-if="busy" :size="15" class="spinner" />{{
          busy ? '正在登录…' : '走进我们的空间'
        }}<ArrowRight v-if="!busy" :size="14" />
      </button>
    </form>
    <form v-else class="space-y-5" :aria-busy="busy" @submit.prevent="completeLogin('code')">
      <p class="field-hint">密码已确认，请打开验证器完成第二步。验证码成功使用后不可重复使用。</p>
      <label class="field"
        ><span class="field-label">登录验证码</span
        ><input
          v-model="code"
          class="input"
          inputmode="numeric"
          autocomplete="one-time-code"
          maxlength="6"
          pattern="[0-9]{6}"
          required
          autofocus
          placeholder="6 位验证码"
          :disabled="busy"
      /></label>
      <label class="flex items-start gap-3 text-[12px] leading-6"
        ><input
          v-model="trustDevice"
          type="checkbox"
          class="mt-1 size-4 shrink-0"
          :disabled="busy"
        /><span>信任此设备 30 天，下次密码登录免输验证码。请勿在公用设备选择。</span></label
      >
      <p v-if="error" class="error-text" role="alert">{{ error }}</p>
      <button
        type="submit"
        class="button button-primary w-full"
        :disabled="busy || code.length !== 6"
      >
        <LoaderCircle v-if="busy" :size="15" class="spinner" />验证并登录
      </button>
      <button
        type="button"
        class="text-link"
        :disabled="busy"
        @click="
          secondStep = false;
          code = '';
          error = '';
          trustDevice = false
        "
      >
        重新输入账号密码
      </button>
      <p class="field-hint">
        验证器遗失？<RouterLink
          :to="{ path: '/recover', query: recoveryQuery(username, route.query.redirect) }"
          class="text-link"
          >使用恢复码或邮箱找回</RouterLink
        >
      </p>
    </form>
    <button
      type="button"
      class="button w-full mt-3"
      :disabled="busy || !supported"
      @click="completeLogin('passkey')"
    >
      使用 Passkey / 生物识别登录
    </button>
    <p v-if="error && !secondStep" class="error-text mt-3" role="alert">{{ error }}</p>
    <p v-if="!supported" class="field-hint mt-2">
      当前浏览器或地址不支持 Passkey，可继续使用账号密码。
    </p>
    <button
      v-if="auth.config.demo && !secondStep"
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
