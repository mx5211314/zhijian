<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { CalendarDays, UserPlus } from '@lucide/vue'
import { api, errorMessage } from '../lib/api'
import { accessLost } from '../lib/list-loading'
import { activityTimeRange, responseLabel } from '../lib/activity-time'
import type { Circle, CircleActivity } from '../types'

const props = defineProps<{ circle: Circle; refreshKey: number }>()
const emit = defineEmits<{ accessLost: [] }>()
const activities = ref<CircleActivity[]>([])
const loading = ref(false)
const error = ref('')
const manager = computed(() => props.circle.myRole === 'OWNER' || props.circle.myRole === 'ADMIN')
const compact = computed(() => !loading.value && !error.value && !activities.value.length && !(manager.value && props.circle.pendingJoinCount))
let serial = 0
let controller: AbortController | undefined

async function load() {
  const request = ++serial
  controller?.abort()
  const active = new AbortController()
  controller = active
  activities.value = []
  error.value = ''
  loading.value = true
  try {
    const page = await api.activities(props.circle.id, { filter: 'upcoming' }, active.signal)
    if (request !== serial || active.signal.aborted) return
    activities.value = page.items.slice(0, 3)
  } catch (cause) {
    if (request !== serial || active.signal.aborted) return
    error.value = errorMessage(cause)
    if (accessLost(cause)) emit('accessLost')
  } finally {
    if (request === serial) loading.value = false
  }
}
watch([() => props.circle.id, () => props.refreshKey], () => void load(), { immediate: true })
onBeforeUnmount(() => {
  serial++
  controller?.abort()
})
</script>

<template>
  <section :class="{ 'circle-home-attention-compact': compact }" class="paper-panel circle-home-attention" aria-label="待处理申请与活动" data-circle-home-section="attention">
    <div v-if="compact" class="circle-home-quiet-links">
      <RouterLink v-if="manager" :to="'/circles/' + circle.id + '/requests'" class="text-link">入圈申请 · 0</RouterLink>
      <RouterLink :to="{ path: '/circles/' + circle.id, query: { tab: 'activities' } }" class="text-link">查看或发起活动 →</RouterLink>
    </div>
    <template v-else>
    <div class="circle-home-heading">
      <h2>待处理申请 / 活动</h2>
      <RouterLink :to="{ path: '/circles/' + circle.id, query: { tab: 'activities' } }" class="text-link">全部活动 →</RouterLink>
    </div>
    <RouterLink
      v-if="manager && circle.pendingJoinCount"
      :to="'/circles/' + circle.id + '/requests'"
      class="circle-home-request"
    >
      <UserPlus :size="17" aria-hidden="true" />
      <span>入圈申请<span v-if="circle.pendingJoinCount" class="join-count">{{ circle.pendingJoinCount }}</span><small>{{ circle.pendingJoinCount ? '有朋友等待你确认身份' : '暂无待处理申请' }}</small></span>
      <span class="circle-home-request-action">查看 →</span>
    </RouterLink>
    <p :aria-busy="loading" v-if="loading" class="field-hint py-3" role="status">正在查看近期活动…</p>
    <div v-else-if="error" class="py-3">
      <p class="error-text" role="alert">{{ error }}</p>
      <button type="button" class="text-link" @click="load">重试加载近期活动</button>
    </div>
    <ul v-else-if="activities.length" class="circle-home-activities" aria-label="近期活动">
      <li v-for="activity in activities" :key="activity.id">
        <RouterLink :to="{ path: '/circles/' + circle.id, query: { tab: 'activities', activity: String(activity.id) } }">
          <CalendarDays :size="17" aria-hidden="true" />
          <span class="min-w-0"><strong>{{ activity.title }}</strong><small>{{ activityTimeRange(activity.startsAt, activity.endsAt) }}</small><small>{{ activity.phase === 'ONGOING' ? '正在进行' : '即将开始' }} · {{ responseLabel(activity.myResponse) }}</small></span>
        </RouterLink>
      </li>
    </ul>
    <p v-else class="field-hint py-3">近期还没有活动，下一次见面可以从这里约起。</p>
    </template>
  </section>
</template>

<style scoped>
.circle-home-attention { padding: 18px; margin-top: 18px; }
.circle-home-attention-compact { padding: 0; margin-top: 4px; background: transparent; border-color: transparent; box-shadow: none; }
.circle-home-quiet-links { display: flex; flex-wrap: wrap; justify-content: flex-end; column-gap: 18px; }
.circle-home-heading { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
h2 { color: var(--theme-ink); font-size: 15px; font-weight: 600; }
.text-link { min-height: 44px; }
.circle-home-request, .circle-home-activities a { display: flex; align-items: flex-start; gap: 10px; min-height: 44px; padding: 12px 0; color: var(--theme-ink); overflow-wrap: anywhere; }
.circle-home-request { align-items: center; border-bottom: 1px solid var(--theme-line); font-size: 13px; }
.circle-home-request > span:first-of-type { flex: 1; min-width: 0; }
.circle-home-request-action { flex-shrink: 0; font-size: 12px; }
svg { flex-shrink: 0; margin-top: 2px; }
small { display: block; margin-top: 4px; color: var(--theme-ink); font-size: 12px; }
strong { font-size: 14px; font-weight: 500; }
.circle-home-activities li + li { border-top: 1px solid var(--theme-line); }
</style>
