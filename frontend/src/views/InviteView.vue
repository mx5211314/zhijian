<script setup lang="ts">
import { onMounted, ref } from 'vue'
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
const token = String(route.params.token)
onMounted(async () => {
  try {
    invitation.value = await api.invitation(token)
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    loading.value = false
  }
})
async function join() {
  busy.value = true
  error.value = ''
  try {
    const result = await api.accept(token)
    await space.changed()
    await router.push('/circles/' + result.circleId)
    space.message('朋友到齐，故事可以继续了。')
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <main class="min-h-dvh flex justify-center items-center p-6 bg-[#f4f7eb]">
    <section class="paper-panel w-full max-w-md overflow-hidden">
      <img
        v-if="invitation"
        :src="coverUrl(invitation.coverKey)"
        :alt="invitation.circleName + '的封面'"
        class="w-full h-44"
      />
      <div class="p-7">
        <div v-if="loading" class="loading">
          <LoaderCircle :size="20" class="spinner" />正在打开朋友的邀请…
        </div>
        <template v-if="invitation"
          ><div class="section-kicker flex items-center gap-2">
            <Users :size="13" />YOU ARE ONE OF US
          </div>
          <h1 class="page-title mt-3">「{{ invitation.circleName }}」<br />给你留了一个位置。</h1>
          <p class="page-description mb-6">{{ invitation.description }}</p>
          <RegisterForm v-if="!auth.user" :token="token" /><template v-else
            ><p class="text-[12px] mt-5 text-[#5d784b]">
              以 {{ auth.user.displayName }} 的身份加入圈子
            </p>
            <button class="button button-primary w-full mt-5" :disabled="busy" @click="join">
              <LoaderCircle v-if="busy" :size="15" class="spinner" />加入这个小圈子<ArrowRight
                :size="14"
              /></button></template
          ><RouterLink
            v-if="!auth.user"
            :to="{ path: '/login', query: { redirect: route.fullPath } }"
            class="text-link justify-center w-full mt-4"
            >已经有账号？先登录</RouterLink
          >
          <p class="field-hint mt-6 flex gap-2 items-center">
            <LockKeyhole :size="12" />圈内内容仅对成员可见。
          </p></template
        >
        <p v-if="error" role="alert" class="error-text mt-4">{{ error }}</p>
        <RouterLink v-if="error && !invitation" to="/" class="button mt-5">回到首页</RouterLink>
      </div>
    </section>
  </main>
</template>
