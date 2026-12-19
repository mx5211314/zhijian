<script setup lang="ts">
import ResponsiveImage from '../components/ResponsiveImage.vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { isAxiosError } from 'axios'
import { ArrowRight, LoaderCircle, LockKeyhole, Users } from '@lucide/vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { useSpaceStore } from '../stores/space'
import { api, errorMessage } from '../lib/api'
import { coverUrl } from '../lib/format'
import type { InvitePreview } from '../types'
import RegisterForm from '../components/RegisterForm.vue'
const route = useRoute(),
  router = useRouter(),
  auth = useAuthStore(),
  space = useSpaceStore()
const invitation = ref<InvitePreview>(),
  error = ref(''),
  loading = ref(true),
  busy = ref(false)
const token = computed(() => String(route.params.token))
const message = ref(''),
  completed = ref(false)
let request = 0
async function load() {
  const current = ++request, target = token.value
  loading.value = true
  invitation.value = undefined
  error.value = ''
  try {
    const result = await api.invitation(target)
    if (current === request) invitation.value = result
  } catch (e) {
    if (current === request) error.value = errorMessage(e)
  } finally {
    if (current === request) loading.value = false
  }
}
watch(token, () => {
  message.value = ''; completed.value = false; busy.value = false
  void load()
}, { immediate: true })
onBeforeUnmount(() => request++)
async function join() {
  if (busy.value || completed.value || !invitation.value) return
  if (!message.value.trim()) {
    error.value = '请简单说明你是谁，让朋友确认身份'
    return
  }
  busy.value = true
  error.value = ''
  const current = request, target = token.value
  try {
    const result = await api.accept(target, message.value.trim())
    if (current !== request) return
    completed.value = true
    invitation.value = undefined
    await space.changed()
    if (current !== request) return
    await router.replace(
      result.currentMember ? '/circles/' + result.circleId : '/join-requests?request=' + result.id,
    )
    space.message(
      result.currentMember ? '你已经在圈子里了。' : '申请已提交，等待圈主或管理员确认。',
    )
  } catch (e) {
    if (current !== request) return
    if (isAxiosError(e) && e.response?.status === 410) invitation.value = undefined
    error.value = completed.value
      ? '申请已经提交，请从“我的入圈申请”查看进度，不用再次申请。'
      : errorMessage(e)
  } finally {
    if (current === request) busy.value = false
  }
}
</script>
<template>
  <main class="min-h-dvh flex justify-center items-center p-6 bg-[var(--theme-surface-soft)]">
    <section class="paper-panel w-full max-w-md overflow-hidden">
      <ResponsiveImage
        v-if="invitation"
        sizes="(max-width: 639px) 90vw, 448px"
        priority
        :src="coverUrl(invitation.coverKey)"
        :alt="invitation.circleName + '的封面'"
        class="w-full h-44"
      />
      <div class="p-7">
        <div :aria-busy="loading" role="status" v-if="loading" class="loading">
          <LoaderCircle :size="20" class="spinner" />正在打开朋友的邀请…
        </div>
        <template v-if="invitation"
          ><div class="section-kicker flex items-center gap-2">
            <Users :size="13" />朋友的邀请
          </div>
          <h1 class="page-title mt-3">申请加入<br />「{{ invitation.circleName }}」</h1>
          <p class="page-description mb-6">{{ invitation.description }}</p>
          <RouterLink
            v-if="invitation.requestId"
            :to="'/join-requests?request=' + invitation.requestId"
            class="button button-primary w-full"
            >查看我的申请<ArrowRight :size="14"
          /></RouterLink>
          <RegisterForm v-else-if="!auth.user" :key="token" :token="token" />
          <form :aria-busy="busy" v-else @submit.prevent="join">
            <p class="text-[13px] mt-5 text-[var(--theme-muted)]">
              以 {{ auth.user.displayName }} 的身份提交申请
            </p>
            <label class="field mt-4"
              ><span class="field-label">我是谁 · 申请说明</span
              ><textarea
                v-model="message"
                class="input !min-h-24"
                required
                maxlength="200"
                :disabled="busy || completed"
                placeholder="让圈主认出你，简单说说你是谁。"
              />
            </label>
            <button
              class="button button-primary w-full mt-5"
              type="submit"
              :disabled="busy || completed"
            >
              <LoaderCircle v-if="busy" :size="15" class="spinner" />提交入圈申请<ArrowRight
                :size="14"
              />
            </button>
          </form>
          <RouterLink
            v-if="!auth.user"
            :to="{ path: '/login', query: { redirect: route.fullPath } }"
            class="text-link justify-center w-full mt-4"
            >已经有账号？先登录</RouterLink
          >
          <p class="field-hint mt-6 flex gap-2 items-center">
            <LockKeyhole :size="12" />一条邀请只供一人申请。朋友确认后，才会开放圈内内容。
          </p></template
        >
        <p v-if="error" role="alert" class="error-text mt-4">{{ error }}</p>
        <button v-if="error && !invitation && !completed" type="button" class="button mt-5" :disabled="loading" @click="load">重新读取邀请</button>
        <RouterLink v-if="completed" to="/join-requests" class="button mt-5"
          >我的入圈申请</RouterLink
        >
        <RouterLink v-if="error && !invitation" to="/" class="button mt-5">回到首页</RouterLink>
      </div>
    </section>
  </main>
</template>
