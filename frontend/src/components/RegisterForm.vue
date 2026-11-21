<script setup lang="ts">
import { ref } from 'vue'
import { ArrowRight, LoaderCircle } from '@lucide/vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { useSpaceStore } from '../stores/space'
import { api, errorMessage } from '../lib/api'
import { passwordError } from '../lib/auth-validation'
import PasswordInput from './PasswordInput.vue'
const props = defineProps<{ token?: string }>()
const auth = useAuthStore(),
  space = useSpaceStore(),
  router = useRouter()
const name = ref(''),
  username = ref(''),
  password = ref(''),
  confirmation = ref(''),
  error = ref(''),
  busy = ref(false)
async function submit() {
  error.value = passwordError(password.value, confirmation.value)
  if (error.value) return
  if (!/^[A-Za-z0-9_]{3,24}$/.test(username.value.trim())) {
    error.value = '账号需为 3—24 位字母、数字或下划线'
    return
  }
  busy.value = true
  try {
    const result = await api.register({
      username: username.value.trim(),
      password: password.value,
      confirmPassword: confirmation.value,
      displayName: name.value,
      invitation: props.token || undefined,
    })
    auth.user = result.user
    await router.push(result.circleId ? '/circles/' + result.circleId : '/profile?welcome=1')
    space.message(
      result.circleId ? '朋友到齐，故事可以继续了。' : '账号创建好了，这是你的个人空间。',
    )
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <form class="space-y-4" @submit.prevent="submit">
    <label class="field"
      ><span class="field-label">朋友怎么称呼你</span
      ><input
        class="input"
        v-model="name"
        required
        maxlength="30"
        autocomplete="nickname"
        :disabled="busy" /></label
    ><label class="field"
      ><span class="field-label">创建账号</span
      ><input
        class="input"
        v-model="username"
        required
        minlength="3"
        maxlength="24"
        pattern="[a-zA-Z0-9_]{3,24}"
        autocomplete="username"
        placeholder="字母、数字或下划线"
        :disabled="busy" /></label
    ><PasswordInput
      v-model="password"
      label="设置密码"
      autocomplete="new-password"
      :minlength="8"
      :maxlength="60"
      placeholder="8—60 个字符"
      :disabled="busy"
    /><PasswordInput
      v-model="confirmation"
      label="确认密码"
      autocomplete="new-password"
      :minlength="8"
      :maxlength="60"
      placeholder="再输入一次密码"
      :disabled="busy"
    />
    <p class="field-hint">保存好账号密码。加入后可以在账号安全中生成一次性恢复码。</p>
    <p class="field-hint">
      注册前请阅读
      <RouterLink to="/terms" target="_blank" class="underline underline-offset-4"
        >使用约定</RouterLink
      >
      和
      <RouterLink to="/privacy" target="_blank" class="underline underline-offset-4"
        >隐私说明</RouterLink
      >，了解圈内记录与主动分享的范围。
    </p>
    <p v-if="error" class="error-text" role="alert">{{ error }}</p>
    <button class="button button-primary w-full" type="submit" :disabled="busy">
      <LoaderCircle v-if="busy" :size="15" class="spinner" />{{
        busy ? '正在创建账号…' : token ? '注册并加入圈子' : '创建我的账号'
      }}<ArrowRight v-if="!busy" :size="14" />
    </button>
  </form>
</template>
