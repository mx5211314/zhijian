<script setup lang="ts">
import { ref, onBeforeUnmount, watch } from 'vue'
import { useAuthStore } from '../stores/auth'
import { useSpaceStore } from '../stores/space'
import {
  listLocalDrafts,
  localDraftView,
  needsSync,
  writingOwner,
  LOCAL_DRAFT_EVENT,
  LOCAL_LOGOUT_EVENT,
  type LocalDraft,
} from '../lib/local-drafts'
import { refreshApplication, updateReady, offlineReady, pwaError } from '../lib/pwa'
import { errorMessage } from '../lib/api'
const auth = useAuthStore(),
  space = useSpaceStore()
const online = ref(navigator.onLine),
  drafts = ref<LocalDraft[]>([]),
  error = ref(''),
  refreshing = ref(false)
let initialOwner = writingOwner()
let serial = 0
async function load() {
  const request = ++serial,
    owner = writingOwner()
  if (!owner) {
    drafts.value = []
    return
  }
  try {
    const result = (await listLocalDrafts(owner.id)).filter(needsSync)
    if (request === serial) drafts.value = result
  } catch {
    /* 编辑器与草稿页负责显示存储错误。 */
  }
}
function connection() {
  online.value = navigator.onLine
  void load()
}
function logoutElsewhere(event?: StorageEvent) {
  if (
    event &&
    event.key !== null &&
    event.key !== LOCAL_LOGOUT_EVENT &&
    event.key !== 'between:writing-owner'
  )
    return
  const active = writingOwner()
  if (
    event?.key === LOCAL_LOGOUT_EVENT ||
    !active ||
    (auth.user && active.id !== auth.user.id) ||
    (initialOwner && (active.id !== initialOwner.id || active.grant !== initialOwner.grant))
  ) {
    auth.contentHidden = true
    space.reset()
    drafts.value = []
  }
}
watch(
  () => auth.user?.id,
  () => {
    initialOwner = writingOwner()
    void load()
  },
  { flush: 'sync' },
)
async function refresh() {
  refreshing.value = true
  try {
    await refreshApplication()
  } catch (cause) {
    error.value = errorMessage(cause)
    refreshing.value = false
  }
}
void load()
window.addEventListener(LOCAL_DRAFT_EVENT, load)
window.addEventListener('online', connection)
window.addEventListener('offline', connection)
window.addEventListener('storage', logoutElsewhere)
onBeforeUnmount(() => {
  serial++
  window.removeEventListener(LOCAL_DRAFT_EVENT, load)
  window.removeEventListener('online', connection)
  window.removeEventListener('offline', connection)
  window.removeEventListener('storage', logoutElsewhere)
})
</script>
<template>
  <aside
    v-if="!online || updateReady || pwaError || drafts.length"
    class="writing-status"
    aria-label="写作与应用状态"
  >
    <p v-if="!online" role="status">
      网络已断开，可以继续写作；待上传照片保存在本机。{{ offlineReady ? '离线启动已准备好。' : '' }}
    </p>
    <p v-if="drafts.length && !space.composer" role="status">
      {{ online ? '有本机草稿待同步' : '发现未完成的本机草稿' }}（{{ drafts.length }} 份）
      <button type="button" class="text-link" @click="space.openDraft(localDraftView(drafts[0]!))">
        恢复未完成内容
      </button>
      <RouterLink class="text-link ml-2" :to="auth.user ? '/drafts' : '/offline'"
        >查看全部</RouterLink
      >
    </p>
    <p v-if="updateReady" role="status">
      有新版可用。<button
        type="button"
        class="text-link"
        :disabled="refreshing || !online"
        @click="refresh"
      >
        保存本机草稿并刷新
      </button>
    </p>
    <p v-if="pwaError || error" class="error-text" role="alert">{{ error || pwaError }}</p>
  </aside>
</template>
<style scoped>
.writing-status {
  position: fixed;
  left: max(12px, env(safe-area-inset-left));
  right: max(12px, env(safe-area-inset-right));
  bottom: calc(82px + env(safe-area-inset-bottom));
  max-width: 700px;
  margin: auto;
  padding: 12px 16px;
  z-index: 45;
  border: 1px solid #ced9c4;
  border-radius: 14px;
  background: #fafbf5;
  color: #435e36;
  box-shadow: 0 6px 24px #29441a18;
  font-size: 13px;
  line-height: 1.7;
}
.writing-status p + p {
  margin-top: 8px;
}
</style>
