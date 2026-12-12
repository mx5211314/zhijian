<script setup lang="ts">
import { computed, ref, onBeforeUnmount, watch } from 'vue'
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
withDefaults(defineProps<{ inline?: boolean }>(), { inline: false })
const auth = useAuthStore(),
  space = useSpaceStore()
const online = ref(navigator.onLine),
  drafts = ref<LocalDraft[]>([]),
  error = ref(''),
  refreshing = ref(false)
const expanded = ref(false)
const panel = ref<HTMLElement>()
const panelHeight = ref(0)
const states = computed(() => {
  const result: string[] = []
  if (error.value || pwaError.value) result.push('error')
  if (!online.value) result.push('offline')
  if (drafts.value.length && !space.composer) result.push('drafts')
  if (updateReady.value) result.push('update')
  return result
})
const visibleStates = computed(() => (expanded.value ? states.value : states.value.slice(0, 1)))
watch(
  () => states.value.join(','),
  () => {
    expanded.value = false
  },
)
let sizeObserver: ResizeObserver | undefined
watch(
  panel,
  (element) => {
    sizeObserver?.disconnect()
    panelHeight.value = element?.getBoundingClientRect().height ?? 0
    if (!element) return
    sizeObserver = new ResizeObserver(() => {
      panelHeight.value = element.getBoundingClientRect().height
    })
    sizeObserver.observe(element)
  },
  { flush: 'post' },
)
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
    serial++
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
  if (refreshing.value || !online.value) return
  refreshing.value = true
  error.value = ''
  try {
    await refreshApplication()
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    refreshing.value = false
  }
}
void load()
window.addEventListener(LOCAL_DRAFT_EVENT, load)
window.addEventListener('online', connection)
window.addEventListener('offline', connection)
window.addEventListener('storage', logoutElsewhere)
onBeforeUnmount(() => {
  sizeObserver?.disconnect()
  serial++
  window.removeEventListener(LOCAL_DRAFT_EVENT, load)
  window.removeEventListener('online', connection)
  window.removeEventListener('offline', connection)
  window.removeEventListener('storage', logoutElsewhere)
})
</script>
<template>
  <div
    v-if="states.length && !inline"
    class="writing-status-space"
    :style="{ '--writing-panel-height': panelHeight + 'px' }"
    aria-hidden="true"
  ></div>
  <aside v-if="states.length" ref="panel" class="writing-status" :class="{ 'writing-status-inline': inline }" aria-label="写作与应用状态">
    <div id="writing-status-items">
      <p v-if="visibleStates.includes('error')" class="error-text" role="alert">
        {{ error || pwaError }}
      </p>
      <p v-if="visibleStates.includes('offline')" role="status">
        网络已断开，可以继续写作；待上传照片保存在本机。{{
          offlineReady ? '离线启动已准备好。' : ''
        }}
      </p>
      <p v-if="visibleStates.includes('drafts')" role="status">
        {{ online ? '有本机草稿待同步' : '发现未完成的本机草稿' }}（{{ drafts.length }} 份）
        <button
          type="button"
          class="text-link"
          @click="space.openDraft(localDraftView(drafts[0]!))"
        >
          恢复未完成内容
        </button>
        <RouterLink class="text-link ml-2" :to="auth.user ? '/drafts' : '/offline'"
          >查看全部</RouterLink
        >
      </p>
      <div v-if="visibleStates.includes('update')" class="writing-update" role="status">
        <div class="writing-update-copy">
          <p class="writing-update-title">有新版可用</p>
          <p class="writing-update-description">点击后会先保存未完成内容，再重新打开页面。</p>
        </div>
        <button
          type="button"
          class="button button-primary writing-update-button"
          :disabled="refreshing || !online"
          @click="refresh"
        >
          {{ refreshing ? '正在准备更新…' : '更新并刷新' }}
        </button>
      </div>
    </div>
    <button
      v-if="states.length > 1"
      type="button"
      class="text-link writing-status-toggle"
      :aria-expanded="expanded"
      aria-controls="writing-status-items"
      @click="expanded = !expanded"
    >
      {{ expanded ? '收起其他状态' : '还有 ' + (states.length - 1) + ' 项状态' }}
    </button>
  </aside>
</template>
<style scoped>
.writing-status-space {
  height: calc(var(--writing-panel-height) + 98px + env(safe-area-inset-bottom));
}
.writing-status {
  position: fixed;
  left: max(12px, env(safe-area-inset-left));
  right: max(12px, env(safe-area-inset-right));
  bottom: calc(82px + env(safe-area-inset-bottom));
  max-width: 700px;
  margin: auto;
  padding: 12px 16px;
  z-index: 45;
  border: 1px solid var(--theme-line);
  border-radius: 14px;
  background: var(--theme-surface);
  color: var(--theme-ink);
  box-shadow: 0 6px 24px rgb(174 55 43 / 9%);
  font-family: var(--font-sans);
  font-size: max(14px, 0.875rem);
  line-height: 1.7;
  max-height: min(42dvh, 320px);
  overflow-y: auto;
  overscroll-behavior: contain;
  overflow-wrap: anywhere;
}
.writing-status p + p {
  margin-top: 8px;
}
.writing-status .text-link {
  display: inline-flex;
  min-height: 44px;
  align-items: center;
  white-space: normal;
}
.writing-status-toggle {
  margin-top: 4px;
}
.writing-status-inline {
  position: static;
  max-width: none;
  margin: 0 0 12px;
  box-shadow: none;
  max-height: min(42dvh, 320px);
}
.writing-update { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.writing-update-copy { flex: 1 1 220px; min-width: 0; font-size: inherit; }
.writing-update-title { font-weight: 600; }
.writing-update-copy .writing-update-description { margin-top: 3px; }
.writing-update .writing-update-button { flex-shrink: 0; min-height: 44px; font-family: inherit; font-size: inherit; }
@media (max-width: 640px) {
  .writing-status-space {
    height: calc(var(--writing-panel-height) + var(--mobile-nav-height, 66px) + 32px);
  }
}
</style>
