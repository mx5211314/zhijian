<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { CheckCheck, Hourglass, RefreshCw } from '@lucide/vue'
import { useCapsuleNoticeStore } from '../stores/capsule-notices'
import { useNotificationUnreadStore } from '../stores/notification-unread'
import { capsules, type CapsuleNotice } from '../lib/capsules'
import { errorMessage } from '../lib/api'
import { fullDate, relativeDate } from '../lib/format'
import '../styles/capsules.css'
const props = defineProps<{ preview?: boolean }>()
const emit = defineEmits<{ navigate: [] }>()
const store = useCapsuleNoticeStore(), router = useRouter(), busy = ref(false), error = ref('')
const unreadStore = useNotificationUnreadStore()
onMounted(() => { if (!store.loading) void store.load() })
async function open(item: CapsuleNotice) {
  if (busy.value) return
  busy.value = true; error.value = ''
  try { await capsules.detail(item.capsuleId); await store.read([item.id]); await router.push({ path: '/capsules', query: { capsule: String(item.capsuleId) } }); emit('navigate') }
  catch (cause) { error.value = errorMessage(cause); void store.load() }
  finally { busy.value = false }
}
async function readAll() {
  if (busy.value || store.loading) return
  busy.value = true; error.value = ''
  try { await unreadStore.readCategory('capsules') }
  catch (cause) { error.value = errorMessage(cause) }
  finally { busy.value = false }
}
</script>
<template>
  <section aria-label="时间胶囊提醒">
    <div class="occasion-toolbar"><span>{{ store.unread ? `${store.unread} 条未读提醒` : '和未来约好的消息' }}</span><button class="text-link" type="button" :disabled="store.loading" @click="store.load"><RefreshCw :size="14" />刷新提醒</button><button v-if="store.unread && !preview" class="text-link" type="button" :disabled="busy || store.loading" @click="readAll"><CheckCheck :size="14" />全部标为已读</button></div>
    <p v-if="error || store.error" class="error-text" role="alert">{{ error || store.error }}</p>
    <p :aria-busy="store.loading" v-if="store.loading && !store.items.length" class="loading" role="status">正在查看胶囊提醒…</p>
    <button v-for="item in preview ? store.items.slice(0, 3) : store.items" :key="item.id" type="button" class="capsule-notice-item" :class="{ unread: !item.read }" :disabled="busy" @click="open(item)"><Hourglass :size="21" aria-hidden="true" /><span><small>{{ item.kind === 'OPENED' ? '胶囊如约开启' : '收到一份未来的心意' }} · {{ relativeDate(item.createdAt) }}</small><strong>{{ item.title }}</strong><span>{{ item.kind === 'OPENED' ? '约定的日期到了，来看看当初留下了什么。' : `${fullDate(item.opensOn)} 开启，点击查看这份约定。` }}</span></span><i v-if="!item.read" aria-label="未读" /></button>
    <p v-if="!store.loading && !store.error && !store.items.length" class="notice-preview-empty">胶囊的邀请与开启消息，会在这里等你。</p>
  </section>
</template>
