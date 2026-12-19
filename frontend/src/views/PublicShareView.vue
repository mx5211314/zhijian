<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Flag, LoaderCircle, RefreshCw } from '@lucide/vue'
import { api, errorMessage } from '../lib/api'
import { useAuthStore } from '../stores/auth'
import { useSpaceStore } from '../stores/space'
import PublicPostBody from '../components/PublicPostBody.vue'
import type { PublicPost } from '../types'
const route = useRoute()
const auth = useAuthStore()
const space = useSpaceStore()
const post = ref<PublicPost>()
const loading = ref(false)
const error = ref('')
let controller: AbortController | undefined
let serial = 0
let timer: ReturnType<typeof setInterval> | undefined
async function load() {
  controller?.abort()
  controller = new AbortController()
  const current = ++serial
  post.value = undefined
  error.value = ''
  loading.value = true
  try {
    const next = await api.publicPost(String(route.params.token), controller.signal)
    if (current === serial) post.value = next
  } catch (cause) {
    if (current === serial) error.value = errorMessage(cause)
  } finally {
    if (current === serial) loading.value = false
  }
}
function visibility() {
  // 切后台时清空旧正文和图片，回到页面再验证分享是否仍有效。
  if (document.hidden) {
    ++serial
    controller?.abort()
    post.value = undefined
    space.safetyReport = undefined
  } else void load()
}
watch(
  () => route.params.token,
  () => void load(),
  { immediate: true },
)
onMounted(() => {
  document.addEventListener('visibilitychange', visibility)
  timer = setInterval(() => {
    if (!document.hidden && !loading.value) void load()
  }, 60000)
})
onBeforeUnmount(() => {
  ++serial
  controller?.abort()
  clearInterval(timer)
  document.removeEventListener('visibilitychange', visibility)
  space.safetyReport = undefined
})
</script>

<template>
  <main class="min-h-dvh bg-[var(--theme-surface-soft)] px-4 py-7 sm:py-12">
    <div class="w-full max-w-2xl mx-auto">
      <header class="flex items-center justify-between gap-3 mb-7">
        <RouterLink to="/" class="text-xl font-medium text-[var(--theme-ink)]">之间</RouterLink>
        <span class="field-hint">一篇主动分享的日常</span>
      </header>
      <section class="paper-panel p-5 sm:p-9" aria-label="分享的日常">
        <p :aria-busy="loading" v-if="loading" class="loading" role="status">
          <LoaderCircle :size="18" class="spinner" />正在打开分享…
        </p>
        <template v-else-if="post">
          <h1 class="sr-only">{{ post.title || '朋友分享的日常' }}</h1>
          <PublicPostBody :post="post" />
          <footer
            class="border-t border-[var(--theme-line)] mt-8 pt-5 flex flex-wrap items-center gap-4 text-xs text-[var(--theme-muted)]"
          >
            <span>此页只供阅读，圈内交流仍留在原来的圈子。</span>
            <button class="text-link min-h-11" @click="load">
              <RefreshCw :size="13" />刷新分享
            </button>
            <button
              v-if="auth.user && post.canReport"
              class="text-link min-h-11"
              @click="space.safetyReport = { publicToken: String(route.params.token) }"
            >
              <Flag :size="13" />举报分享
            </button>
            <RouterLink
              v-else-if="!auth.user"
              :to="{ path: '/login', query: { redirect: route.fullPath } }"
              class="text-link min-h-11"
              >登录后举报</RouterLink
            >
          </footer>
        </template>
        <div v-else class="py-10 text-center">
          <h1 class="page-title text-xl">这篇分享暂时无法查看</h1>
          <p class="page-description mt-3">链接可能已撤回、内容已更新，或你没有访问权限。</p>
          <p v-if="error" class="field-hint mt-3" role="status">{{ error }}</p>
          <button class="button mt-6" @click="load"><RefreshCw :size="14" />重新查看</button>
        </div>
      </section>
      <p class="field-hint text-center mt-6 leading-6">
        日子慢慢，朋友常在。<br />作者可以随时撤回分享，请尊重彼此的故事。
      </p>
    </div>
  </main>
</template>
