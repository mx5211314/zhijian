<script setup lang="ts">
import { computed, ref } from 'vue'
import { ArrowRight, LoaderCircle, LockKeyhole, Users } from '@lucide/vue'
import { api, errorMessage } from '../lib/api'
import { inviteToken } from '../lib/auth-validation'
import { useAuthStore } from '../stores/auth'
import type { InvitePreview } from '../types'
import AuthLayout from '../components/AuthLayout.vue'
import RegisterForm from '../components/RegisterForm.vue'
const invitation = ref(''),
  token = ref(''),
  preview = ref<InvitePreview>(),
  error = ref(''),
  busy = ref(false)
const auth = useAuthStore()
const useInvitation = ref(false)
const requiresInvitation = computed(() => auth.config.registrationMode === 'INVITE_ONLY')
async function verify() {
  if (busy.value) return
  error.value = ''
  const value = inviteToken(invitation.value)
  if (!value) {
    error.value = '请粘贴完整邀请链接，或 32 位邀请码'
    return
  }
  busy.value = true
  try {
    preview.value = await api.invitation(value)
    token.value = value
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
function changeInvitation() {
  preview.value = undefined
  token.value = ''
}
function withoutInvitation() {
  changeInvitation()
  useInvitation.value = false
  error.value = ''
}
</script>
<template>
  <AuthLayout class="register-layout"
    ><span class="section-kicker">A LITTLE SPACE FOR YOU</span>
    <h1
      class="register-title mt-3"
      :aria-label="
        requiresInvitation || useInvitation ? '朋友给你留了个位置。' : '先拥有一个自己的空间。'
      "
    >
      <template v-if="requiresInvitation || useInvitation"
        >朋友给你<span class="register-title-phrase">留了个位置。</span></template
      >
      <template v-else>先拥有一个<span class="register-title-phrase">自己的空间。</span></template>
    </h1>
    <p class="text-[12px] text-[#56684a] mt-3 mb-6">
      {{
        requiresInvitation || useInvitation
          ? '创建账号并说明你是谁，圈主或管理员确认后即可加入。'
          : '设置昵称、账号和密码，就可以开始记录。'
      }}
    </p>
    <template v-if="!requiresInvitation && !useInvitation">
      <RegisterForm />
      <button
        type="button"
        class="button register-invite-entry w-full mt-4"
        @click="useInvitation = true"
      >
        <Users :size="15" />我有朋友的邀请<ArrowRight :size="14" />
      </button>
    </template>
    <form :aria-busy="busy" v-else-if="!preview" class="space-y-5" @submit.prevent="verify">
      <label class="field"
        ><span class="field-label">朋友的邀请链接或邀请码</span
        ><textarea
          v-model="invitation"
          class="input !min-h-24"
          required
          :disabled="busy"
          maxlength="500"
          placeholder="粘贴朋友发给你的邀请链接"
        />
      </label>
      <p v-if="error" class="error-text" role="alert">{{ error }}</p>
      <button type="submit" class="button button-primary w-full" :disabled="busy">
        <LoaderCircle v-if="busy" :size="15" class="spinner" />验证邀请<ArrowRight :size="14" />
      </button>
    </form>
    <template v-else
      ><div class="rounded-xl bg-[#edf2e4] p-4 mb-6">
        <p class="text-[13px] text-[#47653a] flex items-center gap-2">
          <Users :size="16" />{{ preview.circleName }}
        </p>
        <p class="field-hint mt-2">{{ preview.description }}</p>
        <button type="button" class="text-link mt-3" @click="changeInvitation">更换邀请</button>
      </div>
      <RegisterForm :token="token"
    /></template>
    <button
      v-if="!requiresInvitation && useInvitation"
      type="button"
      class="text-link justify-center w-full mt-5"
      @click="withoutInvitation"
    >
      先注册自己的账号
    </button>
    <RouterLink to="/login" class="text-link justify-center w-full mt-6"
      >已经有账号？去登录</RouterLink
    >
    <p class="field-hint mt-6 flex gap-2 items-center">
      <LockKeyhole :size="12" />注册不会让你看到其他人的私密圈子。
    </p></AuthLayout
  >
</template>
