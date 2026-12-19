<script setup lang="ts">
import AppSelect from '../components/AppSelect.vue'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ArrowLeft, LoaderCircle, RefreshCw } from '@lucide/vue'
import { api, errorMessage } from '../lib/api'
import { relativeDate } from '../lib/format'
import FeedbackDiagnostics from '../components/FeedbackDiagnostics.vue'
import PageHeader from '../components/PageHeader.vue'
import type { FeedbackCategory, FeedbackDetail, FeedbackItem, FeedbackPage, FeedbackStatus } from '../types'

const categories: Record<FeedbackCategory, string> = { DISPLAY_ISSUE: '显示异常', UPLOAD_FAILURE: '上传失败', PERMISSION_ISSUE: '权限问题', OPERATION_FAILURE: '操作失败', FEATURE_SUGGESTION: '功能建议' }
const statuses: Record<FeedbackStatus, string> = { PENDING: '待处理', PROCESSING: '处理中', RESOLVED: '已解决' }
const filter = ref<'all' | FeedbackStatus>('PENDING'), items = ref<FeedbackItem[]>([]), cursor = ref<number>()
const selectedId = ref<number>(), detail = ref<FeedbackDetail>(), reply = ref('')
const loading = ref(false), busy = ref(false), error = ref('')
const statusOptions = computed(() => Object.entries(statuses) as [FeedbackStatus, string][])
let listRequest = 0, detailRequest = 0, alive = true
async function load(more = false) {
  const current = ++listRequest, scope = filter.value
  loading.value = true; error.value = ''
  try {
    const page: FeedbackPage = await api.managedFeedback(scope, more ? cursor.value : undefined)
    if (!alive || current !== listRequest || scope !== filter.value) return
    items.value = more ? [...new Map([...items.value, ...page.items].map(row => [row.id, row])).values()] : page.items
    cursor.value = page.nextCursor ?? undefined
  } catch (cause) { if (alive && current === listRequest) error.value = errorMessage(cause) }
  finally { if (alive && current === listRequest) loading.value = false }
}
async function open(id: number) {
  const current = ++detailRequest
  const changed = selectedId.value !== id
  selectedId.value = id; detail.value = undefined; error.value = ''
  if (changed) reply.value = ''
  try {
    const result = await api.feedbackDetail(id)
    if (alive && current === detailRequest && selectedId.value === id) detail.value = result
  } catch (cause) { if (alive && current === detailRequest) error.value = errorMessage(cause) }
}
async function updateStatus(item: FeedbackItem, status: FeedbackStatus) {
  busy.value = true; error.value = ''
  try {
    const updated = await api.updateFeedbackStatus(item.id, status)
    if (!alive) return
    listRequest++; loading.value = false
    items.value = items.value.map(row => row.id === updated.id ? updated : row)
    if (detail.value?.feedback.id === item.id) detail.value.feedback = updated
    if (filter.value !== 'all' && updated.status !== filter.value) items.value = items.value.filter(row => row.id !== item.id)
  } catch (cause) { if (alive) error.value = errorMessage(cause) }
  finally { if (alive) busy.value = false }
}
async function submitReply() {
  if (!detail.value || !reply.value.trim() || busy.value) return
  const id = detail.value.feedback.id, current = detailRequest, body = reply.value.trim()
  busy.value = true; error.value = ''
  try {
    await api.replyToFeedback(id, body)
    if (!alive) return
    if (current === detailRequest && selectedId.value === id) { reply.value = ''; await open(id) }
    if (alive) await load()
  } catch (cause) { if (alive && current === detailRequest) error.value = errorMessage(cause) }
  finally { if (alive) busy.value = false }
}
onMounted(() => void load())
onBeforeUnmount(() => { alive = false; listRequest++; detailRequest++ })
</script>
<template>
  <main class="admin-feedback-page"><RouterLink to="/admin" class="text-link mb-5"><ArrowLeft :size="15" />回到站点管理</RouterLink><PageHeader eyebrow="站点管理" title="意见反馈跟进" description="查看用户反馈，在同一条会话中说明处理结果。" /><p v-if="error" class="admin-feedback-error" role="alert">{{ error }}</p><nav class="admin-feedback-filters" aria-label="反馈状态筛选"><button v-for="entry in ([['PENDING','待处理'],['PROCESSING','处理中'],['RESOLVED','已解决'],['all','全部']] as const)" :key="entry[0]" type="button" :aria-pressed="filter === entry[0]" :class="{ selected: filter === entry[0] }" @click="filter = entry[0]; items = []; void load()">{{ entry[1] }}</button></nav><button type="button" class="button admin-feedback-refresh" :disabled="loading" @click="load()"><RefreshCw :size="16" />刷新</button><p :aria-busy="loading" v-if="loading && !items.length" role="status">正在读取反馈…</p><p v-else-if="!items.length" class="paper-panel admin-feedback-empty">当前筛选没有待跟进反馈。</p><div class="admin-feedback-layout"><section class="admin-feedback-list" aria-label="站点反馈列表"><article v-for="item in items" :key="item.id" class="paper-panel admin-feedback-item"><button type="button" class="admin-feedback-open" @click="open(item.id)"><strong>#{{ item.id }} · {{ categories[item.category] }}</strong><span class="admin-feedback-excerpt">{{ item.description }}</span><small>{{ item.pagePath || '未注明页面' }} · 用户 #{{ item.userId }} · {{ relativeDate(item.updatedAt) }}</small></button><div class="admin-feedback-controls"><label :for="`feedback-status-${item.id}`">处理状态</label><AppSelect :id="`feedback-status-${item.id}`" class="input" :value="item.status" :disabled="busy" @change="updateStatus(item, ($event.target as HTMLSelectElement).value as FeedbackStatus)"><option v-for="[key, label] in statusOptions" :key="key" :value="key">{{ label }}</option></AppSelect></div></article><button v-if="cursor" type="button" class="button" :disabled="loading" @click="load(true)">加载更早的反馈</button></section><aside v-if="detail" class="paper-panel admin-feedback-detail"><div class="admin-feedback-detail-title"><div><div class="section-kicker">反馈 #{{ detail.feedback.id }}</div><h2>{{ categories[detail.feedback.category] }}</h2></div><span>{{ statuses[detail.feedback.status] }}</span></div><p class="admin-feedback-path">用户 #{{ detail.feedback.userId }} · {{ detail.feedback.pagePath || '未注明页面' }} · {{ relativeDate(detail.feedback.createdAt) }}</p><FeedbackDiagnostics v-bind="detail.feedback" /><p class="admin-feedback-description">{{ detail.feedback.description }}</p><img v-if="detail.feedback.hasScreenshot" :src="`/api/feedback/${detail.feedback.id}/screenshot`" alt="用户反馈截图" class="admin-feedback-image" /><h3>沟通记录</h3><article v-for="message in detail.messages" :key="message.id" class="admin-feedback-message"><strong>{{ message.authorRole === 'ADMIN' ? '站长' : message.displayName }}</strong><small>{{ relativeDate(message.createdAt) }}</small><p>{{ message.body }}</p></article><form :aria-busy="busy" class="admin-feedback-reply" @submit.prevent="submitReply"><label for="admin-feedback-reply">站长回复</label><textarea id="admin-feedback-reply" v-model="reply" class="input" maxlength="4000" rows="4" placeholder="向用户说明处理进展或结果"></textarea><button class="button button-primary" :disabled="busy || !reply.trim()"><LoaderCircle v-if="busy" :size="16" class="spin" />发送回复</button></form></aside></div></main>
</template>
<style scoped>
.admin-feedback-page{max-width:1100px;margin:auto;padding-bottom:44px}.admin-feedback-page header{margin-bottom:23px}.admin-feedback-page header h1{font-size:30px}.admin-feedback-filters{display:flex;gap:8px;flex-wrap:wrap;margin:22px 0 14px}.admin-feedback-filters button{border:1px solid var(--theme-line);border-radius:999px;background:var(--theme-surface);padding:8px 14px;color:var(--theme-ink)}.admin-feedback-filters button.selected{background:var(--theme-accent-soft);border-color:var(--theme-accent-line);color:var(--theme-accent);font-weight:600}.admin-feedback-refresh{margin-bottom:16px}.admin-feedback-layout{display:grid;grid-template-columns:minmax(300px,1fr) minmax(300px,.9fr);gap:16px;align-items:start}.admin-feedback-list{display:grid;gap:10px}.admin-feedback-item{padding:14px}.admin-feedback-open{width:100%;display:grid;gap:6px;border:0;background:transparent;padding:0;text-align:left}.admin-feedback-open small,.admin-feedback-path,.admin-feedback-message small{color:var(--theme-muted);font-size:12px}.admin-feedback-excerpt{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.admin-feedback-controls{display:flex;align-items:center;gap:9px;margin-top:12px;font-size:12px}.admin-feedback-controls select{width:auto;min-width:130px;padding:6px 9px}.admin-feedback-detail{position:sticky;top:18px;padding:19px}.admin-feedback-detail-title{display:flex;align-items:center;justify-content:space-between;gap:10px}.admin-feedback-detail-title h2{margin:4px 0}.admin-feedback-description{white-space:pre-wrap;padding:12px;background:var(--theme-surface-soft);border-radius:10px}.admin-feedback-image{max-width:100%;max-height:300px;margin:12px auto;border-radius:10px}.admin-feedback-detail h3{font-size:16px}.admin-feedback-message{padding:11px;margin:9px 0;background:var(--theme-surface-soft);border-radius:9px}.admin-feedback-message small{float:right}.admin-feedback-message p{white-space:pre-wrap;margin:6px 0 0}.admin-feedback-reply{display:grid;gap:9px;margin-top:18px}.admin-feedback-reply button{justify-self:end}.admin-feedback-error{padding:10px;color:var(--theme-danger);background:var(--theme-danger-soft);border-radius:8px}.admin-feedback-empty{padding:18px;text-align:center}.spin{animation:feedback-spin 1s linear infinite}@keyframes feedback-spin{to{transform:rotate(360deg)}}@media(max-width:780px){.admin-feedback-layout{grid-template-columns:1fr}.admin-feedback-detail{position:static}}
</style>
