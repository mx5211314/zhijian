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
  busy = ref(false),
  completed = ref(false),
  completedPath = ref('')
const joinMessage = ref('')
async function submit() {
  if (busy.value || completed.value) return
  error.value = passwordError(password.value, confirmation.value)
  if (error.value) return
  if (!/^[A-Za-z0-9_]{3,24}$/.test(username.value.trim())) {
    error.value = '账号需为 3—24 位字母、数字或下划线'
    return
  }
  if (!name.value.trim()) {
    error.value = '请填写朋友怎么称呼你'
    return
  }
  if (props.token && !joinMessage.value.trim()) {
    error.value = '请简单说明你是谁，让朋友确认身份'
    return
  }
  busy.value = true
  try {
    const result = await api.register({
      username: username.value.trim(),
      password: password.value,
      confirmPassword: confirmation.value,
      displayName: name.value.trim(),
      invitation: props.token || undefined,
      joinMessage: props.token ? joinMessage.value.trim() : undefined,
    })
    auth.user = result.user
    auth.contentHidden = false
    completed.value = true
    completedPath.value = result.joinRequestId
      ? '/join-requests?request=' + result.joinRequestId
      : result.circleId
        ? '/circles/' + result.circleId
        : '/profile?welcome=1'
    password.value = confirmation.value = ''
    await router.replace(completedPath.value)
    space.message(
      result.joinRequestId
        ? '账号已创建，入圈申请已提交，等待朋友确认。'
        : result.circleId
          ? '朋友到齐，故事可以继续了。'
          : '账号创建好了，这是你的个人空间。',
    )
  } catch (e) {
    error.value = completed.value
      ? '账号已经创建成功，但页面暂时没有打开。请点击“进入我的空间”，不用再次注册。'
      : errorMessage(e)
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <form :aria-busy="busy" class="space-y-4" @submit.prevent="submit">
    <label class="field"
      ><span class="field-label">朋友怎么称呼你</span
      ><input
        class="input"
        v-model="name"
        required
        maxlength="30"
        autocomplete="nickname"
        :disabled="busy || completed" /></label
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
        :disabled="busy || completed" /></label
    ><PasswordInput
      v-model="password"
      label="设置密码"
      autocomplete="new-password"
      :minlength="8"
      :maxlength="60"
      placeholder="8—60 个字符"
      :disabled="busy || completed"
    /><PasswordInput
      v-model="confirmation"
      label="确认密码"
      autocomplete="new-password"
      :minlength="8"
      :maxlength="60"
      placeholder="再输入一次密码"
      :disabled="busy || completed"
    />
    <label v-if="token" class="field"
      ><span class="field-label">我是谁 · 申请说明</span
      ><textarea
        v-model="joinMessage"
        class="input !min-h-22"
        required
        maxlength="200"
        :disabled="busy || completed"
        placeholder="告诉朋友你是谁，例如：我是上周一起露营的 Xin。"
      />
    </label>
    <p class="field-hint">保存好账号密码。可以在账号安全中生成一次性恢复码。</p>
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
    <RouterLink v-if="completed && error" :to="completedPath" class="button button-primary w-full"
      >进入我的空间<ArrowRight :size="14"
    /></RouterLink>
    <button v-else class="button button-primary w-full" type="submit" :disabled="busy || completed">
      <LoaderCircle v-if="busy" :size="15" class="spinner" />{{
        busy ? '正在创建账号…' : token ? '注册并申请加入' : '创建我的账号'
      }}<ArrowRight v-if="!busy" :size="14" />
    </button>
  </form>
</template>
