<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useNotificationUnreadStore } from '../stores/notification-unread'
import { ArrowRight, CheckCheck, LoaderCircle, RefreshCw, ShieldCheck } from '@lucide/vue'
import { accountDevices, securityDate, type SecurityEvent } from '../lib/account-devices'
import { errorMessage } from '../lib/api'

const items = ref<SecurityEvent[]>([]),
  cursor = ref<number>(),
  loading = ref(false),
  reading = ref(false)
const props = defineProps<{ preview?: boolean }>()
const error = ref(''),
  message = ref(''),
  loaded = ref(false)
let disposed = false
let refreshPending = false
const unreadStore = useNotificationUnreadStore()
watch(() => unreadStore.lastRead, result => {
  if (result?.category !== 'security') return
  const ids = new Set(result.ids)
  items.value = items.value.map(item => ids.has(item.id) ? { ...item, read: true } : item)
}, { flush: 'sync' })

async function load(more = false) {
  if (disposed) return
  if (loading.value || reading.value) {
    if (!more) refreshPending = true
    return
  }
  if (more && !cursor.value) return
  refreshPending = false
  loading.value = true
  error.value = ''
  message.value = ''
  try {
    const page = await accountDevices.events(more ? cursor.value : undefined)
    if (disposed || refreshPending) return
    const combined = more ? [...items.value, ...page.items] : page.items
    items.value = [...new Map(combined.map((item) => [item.id, item])).values()]
    cursor.value = page.nextCursor
    loaded.value = true
  } catch (cause) {
    if (!disposed) error.value = errorMessage(cause)
  } finally {
    loading.value = false
    if (refreshPending && !disposed) void load()
  }
}
async function read() {
  if (reading.value || loading.value || !items.value.length) return
  const throughId = Math.max(...items.value.map((item) => item.id))
  reading.value = true
  error.value = message.value = ''
  try {
    await accountDevices.read(throughId)
    if (disposed) return
    items.value = items.value.map((item) => (item.id <= throughId ? { ...item, read: true } : item))
    message.value = '已将当前记录及更早的安全提醒标为已读。'
    window.dispatchEvent(new Event('between:security-read'))
  } catch (cause) {
    if (!disposed) error.value = errorMessage(cause)
  } finally {
    reading.value = false
    if (refreshPending && !disposed) void load()
  }
}
function refresh() {
  void load()
}
function focus() {
  if (document.visibilityState === 'visible') refresh()
}
onMounted(() => {
  void load()
  window.addEventListener('between:security-updated', refresh)
  window.addEventListener('focus', focus)
  document.addEventListener('visibilitychange', focus)
  if (window.location?.hash === '#security-events')
    void nextTick(() =>
      document.getElementById('security-events')?.scrollIntoView({ block: 'start' }),
    )
})
onBeforeUnmount(() => {
  disposed = true
  window.removeEventListener('between:security-updated', refresh)
  window.removeEventListener('focus', focus)
  document.removeEventListener('visibilitychange', focus)
})
</script>

<template>
  <section
    id="security-events"
    :class="preview ? 'security-preview' : 'paper-panel p-5 sm:p-6 mb-5 scroll-mt-24'"
    aria-labelledby="security-events-heading"
  >
    <div class="flex items-start justify-between gap-3">
      <div>
        <h2 id="security-events-heading" class="flex gap-2 items-center text-[15px]">
          <ShieldCheck :size="18" />近期安全操作记录
        </h2>
        <p v-if="!preview" class="field-hint mt-2">最近 90 天的登录、密码和找回邮箱变更，仅自己可见。</p>
      </div>
      <button v-if="!preview"
        type="button"
        class="icon-button shrink-0"
        aria-label="刷新安全操作记录"
        :disabled="loading || reading"
        @click="refresh"
      >
        <RefreshCw :size="15" :class="{ spinner: loading }" />
      </button>
    </div>
    <div v-if="!preview" class="flex flex-wrap gap-3 items-center mt-4">
      <button
        type="button"
        class="text-link"
        :disabled="loading || reading || !items.some((item) => item.alert && !item.read)"
        @click="read"
      >
        <LoaderCircle v-if="reading" :size="13" class="spinner" /><CheckCheck
          v-else
          :size="13"
        />标为已读
      </button>
      <span class="field-hint">安全提醒不受圈子免打扰影响</span>
    </div>
    <p v-if="error" class="error-text mt-4" role="alert">
      {{ error }}
      <button type="button" class="text-link" :disabled="loading || reading" @click="load(false)">
        重新读取
      </button>
    </p>
    <p v-if="message" role="status" class="field-hint mt-3">{{ message }}</p>
    <p :aria-busy="loading" v-if="loading && !loaded" role="status" class="field-hint mt-4">正在读取安全记录…</p>
    <p v-if="loaded && !items.length" class="field-hint mt-5">最近 90 天还没有安全操作记录。</p>
    <ol class="divide-y divide-[var(--theme-line)] mt-2" aria-label="账号安全操作">
      <li v-for="item in (props.preview ? items.slice(0, 2) : items)" :key="item.id" class="py-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 class="text-[13px] font-medium flex items-center gap-2">
            <span
              v-if="item.alert && !item.read"
              class="size-1.5 rounded-full bg-[var(--theme-danger)]"
              role="img"
              aria-label="未读提醒"
            ></span
            >{{ item.title }}
          </h3>
          <time class="field-hint" :datetime="item.createdAt">{{
            securityDate(item.createdAt)
          }}</time>
        </div>
        <p class="text-[12px] leading-6 text-[var(--theme-ink)] mt-2 break-words">{{ item.body }}</p>
        <p v-if="!preview" class="field-hint mt-1">{{ item.deviceName }} · {{ item.addressHint }}</p>
      </li>
    </ol>
    <RouterLink v-if="preview" class="security-preview-all" to="/security#security-events">查看全部安全记录<ArrowRight :size="14" /></RouterLink>
    <button
      v-if="cursor && !preview"
      type="button"
      class="button mt-3"
      :disabled="loading || reading"
      @click="load(true)"
    >
      <LoaderCircle v-if="loading" :size="13" class="spinner" />{{
        loading ? '正在读取…' : '查看更早记录'
      }}
    </button>
    <p v-if="!preview" class="field-hint mt-4">
      如有不是本人进行的操作，请检查登录设备并修改密码。时间均为北京时间。
    </p>
  </section>
</template>
