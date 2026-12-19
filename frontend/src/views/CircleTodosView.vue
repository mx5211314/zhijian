<script setup lang="ts">
import AppSelect from '../components/AppSelect.vue'
import PageHeader from '../components/PageHeader.vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ArrowRight, CalendarClock, CheckCheck, CircleAlert, ClipboardList, LoaderCircle, RefreshCw, Users } from '@lucide/vue'
import { RouterLink } from 'vue-router'
import { api, errorMessage } from '../lib/api'
import { useSpaceStore } from '../stores/space'
import { useAuthStore } from '../stores/auth'
import type { CircleTodo, CircleTodoType } from '../types'

const space = useSpaceStore(), auth = useAuthStore()
const items = ref<CircleTodo[]>([]), loading = ref(false), error = ref('')
const selectedCircle = ref('all')
const circles = computed(() => space.circles.filter(circle => circle.status === 'ACTIVE'))
const total = computed(() => items.value.length)
const sections = computed(() => {
  const groups: { key: string; label: string; items: CircleTodo[] }[] = []
  const map = new Map<string, CircleTodo[]>()
  for (const item of items.value) {
    const key = item.circleId == null ? 'site' : String(item.circleId)
    const group = map.get(key) ?? []
    group.push(item); map.set(key, group)
  }
  for (const [key, rows] of map) groups.push({ key, label: rows[0]?.circleName ?? '站点事务', items: rows })
  return groups
})
const labels: Record<CircleTodoType, string> = {
  JOIN_REQUEST: '入圈申请', EXPIRING_INVITE: '邀请提醒', ACTIVITY_RESPONSE: '活动回复',
  MEMORY_CALL: '共同回忆', MEMORY_GAME: '回忆小游戏', MEMORY_COLLABORATION: '回忆协作',
  CONTENT_REPORT: '举报审核', SITE_FEEDBACK: '意见反馈',
}
let active: AbortController | undefined, serial = 0
async function load() {
  active?.abort()
  const controller = new AbortController(), request = ++serial
  active = controller; loading.value = true; error.value = ''
  try {
    if (!space.loaded) await space.load()
    if (request !== serial || controller.signal.aborted) return
    const id = selectedCircle.value === 'all' ? undefined : Number(selectedCircle.value)
    const next = await api.circleTodos(id, controller.signal)
    if (request === serial && !controller.signal.aborted) items.value = next
  } catch (cause) {
    if (request === serial && !controller.signal.aborted) { error.value = errorMessage(cause); items.value = [] }
  } finally { if (request === serial) loading.value = false }
}
function dueLabel(value: string | null) {
  if (!value) return '持续进行'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(date)
}
function validHref(path: string) { return path.startsWith('/') && !path.startsWith('//') ? path : '/circle-todos' }
watch(() => [selectedCircle.value, auth.user?.id, auth.contentHidden, space.refreshKey], () => {
  items.value = []
  if (!auth.user || auth.contentHidden) {
    serial++
    active?.abort()
    items.value = []
    loading.value = false
    error.value = ''
    return
  }
  void load()
}, { immediate: true })
onBeforeUnmount(() => { serial++; active?.abort() })
</script>

<template>
  <section class="circle-todos mx-auto w-full max-w-4xl min-w-0 px-1 pb-8" aria-labelledby="todo-title">
    <PageHeader class="todo-page-heading" title-id="todo-title" eyebrow="一起把事情做好" title="圈子待办中心" description="等你回应、整理或确认的事情，都收在这里。">
      <template #actions>
      <button class="button todo-refresh" type="button" :disabled="loading" @click="load"><RefreshCw :size="15" :class="{ 'animate-spin': loading }" />刷新</button>
      </template>
    </PageHeader>

    <div class="todo-toolbar">
      <label class="field todo-filter"><span class="field-label">查看范围</span><AppSelect v-model="selectedCircle" class="input"><option value="all">所有圈子与我可管理的站点事项</option><option v-for="circle in circles" :key="circle.id" :value="String(circle.id)">{{ circle.name }}</option></AppSelect></label>
      <p class="todo-count" aria-live="polite">{{ loading ? '正在汇总…' : '当前有 ' + total + ' 项待处理' }}</p>
    </div>

    <div v-if="error" class="paper-panel todo-state" role="alert"><CircleAlert :size="20" /><div><strong>暂时没能加载待办</strong><p>{{ error }}</p><button class="text-link mt-2" type="button" @click="load">重试</button></div></div>
    <div v-else-if="loading && !items.length" class="paper-panel todo-state" role="status" aria-busy="true"><LoaderCircle class="animate-spin" :size="20" />正在查看你有权限处理的事项…</div>
    <section v-else-if="!items.length" class="paper-panel todo-empty" aria-live="polite">
      <div class="todo-empty-icon"><CheckCheck :size="25" /></div><h2>暂时没有待办</h2><p>需要你回应或处理的事情会显示在这里。可以回圈子看看最近的安排。</p><RouterLink to="/circles" class="button button-primary mt-3"><Users :size="15" />回到我的圈子<ArrowRight :size="15" /></RouterLink>
    </section>
    <div v-else class="todo-groups">
      <section v-for="group in sections" :key="group.key" class="todo-group" :aria-labelledby="'todo-group-' + group.key">
        <header class="todo-group-heading"><h2 :id="'todo-group-' + group.key">{{ group.label }}</h2><span>{{ group.items.length }} 项</span></header>
        <ul class="todo-list">
          <li v-for="item in group.items" :key="item.key">
            <RouterLink :to="validHref(item.href)" class="todo-card">
              <span class="todo-card-icon" aria-hidden="true"><Users v-if="item.type === 'JOIN_REQUEST' || item.type === 'EXPIRING_INVITE'" :size="18" /><CalendarClock v-else-if="item.type === 'ACTIVITY_RESPONSE'" :size="18" /><ClipboardList v-else :size="18" /></span>
              <span class="todo-card-copy"><span class="todo-card-meta"><span class="todo-tag">{{ labels[item.type] }}</span><span v-if="item.dueAt" class="todo-due">{{ dueLabel(item.dueAt) }}</span></span><strong>{{ item.title }}</strong><span class="todo-description">{{ item.description }}</span></span>
              <ArrowRight class="todo-arrow" :size="17" aria-hidden="true" />
            </RouterLink>
          </li>
        </ul>
      </section>
    </div>
    <p v-if="items.length" class="todo-cap-note">这里展示部分当前待办，最多 100 项；完整列表请进入对应功能查看。处理后刷新即可更新。</p>
  </section>
</template>

<style scoped>
.circle-todos { display: grid; grid-template-columns: minmax(0, 1fr); gap: 18px; }
.todo-hero { display: flex; align-items: center; gap: 14px; padding: clamp(16px, 3vw, 22px); border: 1px solid var(--theme-line); border-radius: 10px; background: linear-gradient(120deg, var(--theme-surface) 0%, var(--theme-surface-soft) 100%); }
.todo-hero-icon, .todo-empty-icon { display: grid; flex: 0 0 auto; place-items: center; width: 44px; height: 44px; border-radius: 10px; color: var(--theme-accent); background: var(--theme-accent-soft); }
.todo-refresh { flex: 0 0 auto; min-height: 44px; }
.todo-toolbar { display: flex; align-items: end; justify-content: space-between; flex-wrap: wrap; gap: 12px; }
.todo-filter { width: min(100%, 360px); max-width: 100%; flex: 0 1 360px; }
.todo-count { padding: 0 2px 5px; color: var(--theme-muted); font-size: 13px; }
.todo-groups { display: grid; gap: 18px; }
.todo-group { min-width: 0; }
.todo-group-heading { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; padding: 0 3px 8px; color: var(--theme-ink); }
.todo-group-heading h2 { min-width: 0; font-size: 16px; font-weight: 600; overflow-wrap: anywhere; }
.todo-group-heading > span { color: var(--theme-muted); font-size: 12px; flex-shrink: 0; }
.todo-list { overflow: hidden; border: 1px solid var(--theme-line); border-radius: 10px; background: var(--theme-surface); }
.todo-list li + li { border-top: 1px solid var(--theme-line); }
.todo-card { display: flex; align-items: center; gap: 12px; min-height: 70px; padding: 12px 14px; color: inherit; text-decoration: none; transition: background .15s ease; }
.todo-card:hover, .todo-card:focus-visible { background: var(--theme-surface-soft); }
.todo-card:focus-visible { outline: 2px solid var(--theme-focus); outline-offset: -2px; }
.todo-card-icon { display: grid; flex: 0 0 auto; place-items: center; width: 36px; height: 36px; border-radius: 8px; color: var(--theme-ink); background: var(--theme-surface-soft); }
.todo-card-copy { display: grid; min-width: 0; flex: 1; gap: 4px; }
.todo-card-meta { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 5px 12px; }
.todo-tag { color: var(--theme-muted); font-size: 12px; }
.todo-due { color: var(--theme-warning); font-size: 12px; }
.todo-card-copy > strong { color: var(--theme-ink); font-size: 14px; font-weight: 600; overflow-wrap: anywhere; }
.todo-description { color: var(--theme-muted); font-size: 13px; line-height: 1.55; overflow-wrap: anywhere; }
.todo-arrow { flex: 0 0 auto; color: var(--theme-muted); }
.todo-state, .todo-empty { display: flex; align-items: center; gap: 12px; padding: 20px; border-radius: 10px; color: var(--theme-ink); }
.todo-state p { margin-top: 5px; font-size: 13px; color: var(--theme-muted); overflow-wrap: anywhere; }
.todo-empty { flex-direction: column; text-align: center; padding: clamp(22px, 6vw, 38px); }
.todo-empty-icon { width: 48px; height: 48px; border-radius: 10px; }
.todo-empty h2 { color: var(--theme-ink); font-size: 17px; font-weight: 600; }
.todo-empty p { max-width: 430px; color: var(--theme-muted); font-size: 13px; line-height: 1.65; }
.todo-empty .button { min-height: 44px; }
.todo-cap-note { color: var(--theme-muted); font-size: 12px; text-align: center; }
@media (max-width: 430px) {
  .circle-todos { gap: 14px; }
  .todo-hero { display: grid; grid-template-columns: 40px minmax(0, 1fr); align-items: start; gap: 12px; }
  .todo-hero-icon { width: 40px; height: 40px; border-radius: 13px; }
  .todo-hero > div:nth-child(2) { grid-column: 2; grid-row: 1; width: 100%; }
  .todo-refresh { grid-column: 2; grid-row: 2; justify-self: start; margin-left: 0; }
  .todo-card { align-items: flex-start; gap: 10px; padding: 13px 11px; }
  .todo-card-icon { width: 34px; height: 34px; border-radius: 11px; }
  .todo-arrow { width: 15px; margin-top: 10px; }
}
</style>
