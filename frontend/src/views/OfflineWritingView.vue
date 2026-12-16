<script setup lang="ts">
import { ref, onBeforeUnmount } from 'vue'
import DraftsView from './DraftsView.vue'
import { clearLocalWriting, writingOwner, LOCAL_LOGOUT_EVENT } from '../lib/local-drafts'
import { useAuthStore } from '../stores/auth'
import { useConfirmationStore } from '../stores/confirmation'
import { useSpaceStore } from '../stores/space'
import { errorMessage } from '../lib/api'
const owner = ref(writingOwner())
const error = ref('')
const auth = useAuthStore(),
  confirmation = useConfirmationStore(),
  space = useSpaceStore()
function changed() {
  owner.value = writingOwner()
}
async function leave() {
  if (
    !(await confirmation.ask({
      title: '清理本机写作空间？',
      message: '此设备暂存的文字和待上传照片会被删除，云端草稿会保留。',
      confirmLabel: '清理本机草稿',
      tone: 'danger',
    }))
  )
    return
  try {
    await clearLocalWriting()
    space.reset()
    changed()
  } catch (cause) {
    error.value = errorMessage(cause)
  }
}
window.addEventListener('storage', changed)
window.addEventListener(LOCAL_LOGOUT_EVENT, changed)
onBeforeUnmount(() => {
  window.removeEventListener('storage', changed)
  window.removeEventListener(LOCAL_LOGOUT_EVENT, changed)
})
</script>
<template>
  <section class="gallery-offline-page">
  <main class="max-w-3xl mx-auto px-5 py-8 pb-28">
    <p class="paper-panel p-4 mb-6" role="status">
      本机写作空间 · 这里仅显示当前设备暂存的草稿。同步前会重新确认登录状态。
    </p>
    <DraftsView v-if="owner && !auth.contentHidden" local-only />
    <div v-else class="paper-panel p-6">
      <h1 class="page-title">请联网登录后开启离线写作</h1>
      <p class="mt-3">本机还没有可恢复的写作身份。</p>
    </div>
    <RouterLink to="/login" class="button mt-6">返回登录并同步</RouterLink>
    <button v-if="owner" type="button" class="button mt-6 ml-2" @click="leave">清理本机草稿</button>
    <p v-if="error" class="error-text mt-3" role="alert">{{ error }}</p>
  </main>
  </section>
</template>
