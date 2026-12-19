<script setup lang="ts">
import AppSelect from '../components/AppSelect.vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ArrowLeft, Camera, LoaderCircle, MessageSquareText, RefreshCw, Send } from '@lucide/vue'
import { useRoute, useRouter } from 'vue-router'
import { api, errorMessage } from '../lib/api'
import { relativeDate } from '../lib/format'
import FeedbackDiagnostics from '../components/FeedbackDiagnostics.vue'
import PageHeader from '../components/PageHeader.vue'
import { supportContext } from '../lib/support-context'
import type { FeedbackCategory, FeedbackDetail, FeedbackItem, FeedbackPage } from '../types'

const route = useRoute(), router = useRouter()
const categoryLabels: Record<FeedbackCategory, string> = {
  DISPLAY_ISSUE: '显示异常', UPLOAD_FAILURE: '上传失败', PERMISSION_ISSUE: '权限问题', OPERATION_FAILURE: '操作失败', FEATURE_SUGGESTION: '功能建议',
}
const statusLabels = { PENDING: '待处理', PROCESSING: '处理中', RESOLVED: '已解决' }
const selectedCategory = ref<FeedbackCategory>('DISPLAY_ISSUE')
const diagnostics = ref(supportContext())
if (/FORBIDDEN|PERMISSION/.test(diagnostics.value.errorCode)) selectedCategory.value = 'PERMISSION_ISSUE'
else if (/UPLOAD|FILE|IMAGE/.test(diagnostics.value.errorCode)) selectedCategory.value = 'UPLOAD_FAILURE'
const description = ref('')
const screenshotFile = ref<File>()
const screenshotPreview = ref('')
const screenshotError = ref('')
const sending = ref(false), loading = ref(false), error = ref(''), sent = ref('')
const items = ref<FeedbackItem[]>([]), cursor = ref<number>()
const selected = ref<FeedbackDetail>()
const detailDialog = ref<HTMLDialogElement>()
const detailPanel = ref<HTMLElement>()
const reply = ref(''), sendingReply = ref(false)
const detailLoading = ref(false)
let detailOpener: HTMLElement | null = null
let screenshotRequest = 0, listRequest = 0, detailRequest = 0, alive = true
const detailId = computed(() => { const id = Number(route.query.id); return Number.isSafeInteger(id) && id > 0 ? id : undefined })
function statusLabel(status: FeedbackItem['status']) { return statusLabels[status] ?? statusLabels.PENDING }
function statusClass(status: FeedbackItem['status']) { return 'feedback-status feedback-status-' + status.toLowerCase() }
async function load() {
  const current = ++listRequest
  loading.value = true; error.value = ''
  try {
    const page: FeedbackPage = await api.feedback()
    if (alive && current === listRequest) { items.value = [...page.items]; cursor.value = page.nextCursor ?? undefined }
  } catch (cause) { if (alive && current === listRequest) error.value = errorMessage(cause) }
  finally { if (alive && current === listRequest) loading.value = false }
}
async function loadMore() {
  if (!cursor.value || loading.value) return
  const current = ++listRequest
  loading.value = true; error.value = ''
  try {
    const page: FeedbackPage = await api.feedback(cursor.value)
    if (alive && current === listRequest) {
      items.value = [...new Map([...items.value, ...page.items].map(row => [row.id, row])).values()]
      cursor.value = page.nextCursor ?? undefined
    }
  } catch (cause) { if (alive && current === listRequest) error.value = errorMessage(cause) }
  finally { if (alive && current === listRequest) loading.value = false }
}
async function openDetail(id: number) {
  const current = ++detailRequest
  if (!(document.activeElement instanceof HTMLElement && detailPanel.value?.contains(document.activeElement)))
    detailOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null
  error.value = ''
  detailLoading.value = true
  try {
    const result = await api.feedbackDetail(id)
    if (alive && current === detailRequest && detailId.value === id) selected.value = result
  } catch (cause) {
    if (alive && current === detailRequest && detailId.value === id) { selected.value = undefined; error.value = errorMessage(cause) }
  } finally { if (alive && current === detailRequest) detailLoading.value = false }
}
watch(detailId, (id) => {
  detailRequest++; selected.value = undefined; detailLoading.value = false; reply.value = ''; error.value = ''
  if (id) void openDetail(id)
}, { immediate: true })
watch(selected, async (value) => {
  if (!value) { detailDialog.value?.close(); return }
  await nextTick()
  if (selected.value !== value) return
  if (detailDialog.value?.open) return
  detailDialog.value?.showModal()
  detailDialog.value?.focus({ preventScroll: true })
})
onBeforeUnmount(() => {
  alive = false; detailRequest++; listRequest++; screenshotRequest++
  detailDialog.value?.close()
  if (detailOpener?.isConnected) detailOpener.focus({ preventScroll: true })
  if (screenshotPreview.value) URL.revokeObjectURL(screenshotPreview.value)
})
onMounted(() => void load())
function chooseScreenshot(event: Event) {
  screenshotRequest++
  const file = (event.target as HTMLInputElement).files?.[0]
  screenshotError.value = ''
  if (screenshotPreview.value) URL.revokeObjectURL(screenshotPreview.value)
  screenshotFile.value = undefined; screenshotPreview.value = ''
  if (!file) return
  if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 8 * 1024 * 1024) {
    screenshotError.value = '请选择 8 MB 以内的 JPG 或 PNG 图片。'; return
  }
  screenshotFile.value = file; screenshotPreview.value = URL.createObjectURL(file)
}
async function compressedScreenshot() {
  const file = screenshotFile.value
  if (!file) return undefined
  const request = ++screenshotRequest
  const bitmap = await createImageBitmap(file)
  try {
    if (bitmap.width * bitmap.height > 20_000_000) throw new Error('截图尺寸过大，请先缩小后重试。')
    const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('截图处理失败，请重试。')
    context.fillStyle = '#ffffff'; context.fillRect(0, 0, canvas.width, canvas.height); context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    let quality = 0.84, blob: Blob | null
    do { blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality)); quality -= 0.12 } while (blob && blob.size > 2 * 1024 * 1024 && quality > 0.45)
    if (!blob || blob.size > 2 * 1024 * 1024) throw new Error('截图压缩后仍超过 2 MB，请换一张图片。')
    const result: string = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('读取截图失败')); reader.onerror = () => reject(new Error('读取截图失败')); reader.readAsDataURL(blob) })
    if (request !== screenshotRequest) throw new Error('截图已更换，请重新提交。')
    return result
  } finally { bitmap.close() }
}
async function submit() {
  if (sending.value || !description.value.trim()) return
  sending.value = true; error.value = ''; sent.value = ''
  try {
    const screenshotDataUrl = await compressedScreenshot()
    const item = await api.createFeedback({ category: selectedCategory.value, description: description.value.trim(), ...diagnostics.value, ...(screenshotDataUrl ? { screenshotDataUrl } : {}) })
    if (!alive) return
    description.value = ''; screenshotFile.value = undefined
    if (screenshotPreview.value) URL.revokeObjectURL(screenshotPreview.value)
    screenshotPreview.value = ''; sent.value = '反馈已提交，可在下方查看处理进度。'
    await load()
    if (alive) await router.replace({ path: '/feedback', query: { id: String(item.id) } })
  } catch (cause) { if (alive) error.value = errorMessage(cause) }
  finally { if (alive) sending.value = false }
}
async function submitReply() {
  if (!selected.value || !reply.value.trim() || sendingReply.value) return
  const id = selected.value.feedback.id, current = detailRequest, body = reply.value.trim()
  sendingReply.value = true; error.value = ''
  try {
    await api.replyToFeedback(id, body)
    if (!alive) return
    if (current === detailRequest && detailId.value === id) { reply.value = ''; await openDetail(id) }
    if (alive) await load()
  } catch (cause) { if (alive && current === detailRequest && detailId.value === id) error.value = errorMessage(cause) }
  finally { if (alive) sendingReply.value = false }
}
async function loadScreenshot() {
  const id = selected.value?.feedback.id
  if (!id) return
  try {
    const blob = await api.feedbackScreenshot(id)
    if (!blob.type.startsWith('image/jpeg')) throw new Error('截图格式异常，无法安全显示。')
    const bitmap = await createImageBitmap(blob)
    try { if (bitmap.width * bitmap.height > 20_000_000) throw new Error('截图尺寸异常，无法显示。') } finally { bitmap.close() }
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url; link.download = `feedback-${id}.jpg`; link.rel = 'noopener'; link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 60000)
  }
  catch (cause) { error.value = errorMessage(cause) }
}
async function closeDetail() {
  const id = selected.value?.feedback.id
  await router.replace({ path: '/feedback' })
  await nextTick()
  const row = id ? document.querySelector<HTMLElement>(`[data-feedback-id="${id}"]`) : null
  const target = row?.isConnected ? row : detailOpener
  if (target?.isConnected) target.focus({ preventScroll: true })
  detailOpener = null
}
function handleDetailKeys(event: KeyboardEvent) {
  if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); void closeDetail(); return }
  if (event.key !== 'Tab') return
  const dialog = event.currentTarget as HTMLElement
  const controls = [...dialog.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled)')]
    .filter(element => element.getClientRects().length > 0)
  if (!controls.length) { event.preventDefault(); dialog.focus(); return }
  const first = controls[0]!, last = controls[controls.length - 1]!
  if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) { event.preventDefault(); last.focus() }
  else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog)) { event.preventDefault(); first.focus() }
}
</script>

<template>
  <main class="feedback-page">
    <RouterLink to="/profile" class="workspace-back-link"><ArrowLeft :size="16" />回到我的空间</RouterLink>
    <PageHeader class="feedback-header" eyebrow="帮助与改进" title="意见反馈" description="遇到问题或有新想法？告诉我们，站长会在这里回复你。" />
    <RouterLink to="/help" class="paper-panel feedback-help-entry"><span><strong>反馈与帮助中心</strong><small>先看看常见问题和操作说明，也许马上就能找到答案。</small></span><ArrowLeft :size="18" style="transform:rotate(180deg)" /></RouterLink>
    <p v-if="error" class="feedback-error" role="alert">{{ error }}</p>
    <p v-if="sent" class="feedback-success" role="status">{{ sent }}</p>
    <div v-if="detailId && !selected" class="paper-panel p-4 mb-4">
      <button type="button" class="text-link" @click="closeDetail"><ArrowLeft :size="16" />返回反馈列表</button>
      <p v-if="detailLoading" role="status" aria-busy="true">正在读取这条反馈…</p>
      <button v-else-if="error" type="button" class="button mt-3" @click="openDetail(detailId)">重新读取反馈</button>
    </div>
    <section v-if="!detailId" class="paper-panel feedback-composer" aria-label="提交新反馈">
      <h2>说说你遇到的情况</h2>
      <label class="feedback-field"><span>反馈类别</span><AppSelect v-model="selectedCategory" class="input"><option v-for="key in (['DISPLAY_ISSUE','UPLOAD_FAILURE','PERMISSION_ISSUE','FEATURE_SUGGESTION'] as const)" :key="key" :value="key">{{ categoryLabels[key] }}</option></AppSelect></label>
      <label class="feedback-field"><span>问题描述</span><textarea v-model="description" class="input feedback-textarea" maxlength="4000" rows="5" placeholder="发生了什么？如果是操作问题，也可以描述一下之前做了什么。"></textarea><small>{{ description.length }}/4000</small></label>
      <label class="feedback-screenshot"><Camera :size="18" /><span>附上截图 <small>选填，JPG 或 PNG，不超过 8 MB</small></span><input type="file" accept="image/jpeg,image/png" @change="chooseScreenshot"></label>
      <img v-if="screenshotPreview" :src="screenshotPreview" alt="待提交的截图预览" class="feedback-preview" />
      <p v-if="screenshotError" class="feedback-error" role="alert">{{ screenshotError }}</p>
      <details class="feedback-auto-context" open><summary>自动记录的问题信息</summary><FeedbackDiagnostics v-bind="diagnostics" /><p>仅记录页面路径和必要的诊断信息。截图由你选择，提交后仅你和站点管理员可查看。</p></details>
      <button class="button button-primary feedback-send" type="button" :disabled="sending || !description.trim() || !!screenshotError" @click="submit"><LoaderCircle v-if="sending" :size="17" class="spinner" /><Send v-else :size="16" />{{ sending ? '正在提交…' : '提交反馈' }}</button>
    </section>
    <section class="feedback-list-section" aria-label="我的反馈"><div class="feedback-list-heading"><div><h2>我的反馈</h2></div><button type="button" class="button" :disabled="loading" @click="load"><RefreshCw :size="16" :class="loading ? 'spinner' : ''" />刷新</button></div>
      <p :aria-busy="loading" v-if="loading && !items.length" class="paper-panel feedback-empty" role="status">正在读取反馈…</p>
      <div v-else-if="!items.length" class="paper-panel feedback-empty"><MessageSquareText :size="25" /><p>还没有提交过反馈。遇到问题，可以从上面的表单告诉站长。</p></div>
      <button v-for="item in items" :key="item.id" :data-feedback-id="item.id" type="button" class="paper-panel feedback-row" :aria-label="`${categoryLabels[item.category]}，${statusLabel(item.status)}`" @click="router.push({ path: '/feedback', query: { id: String(item.id) } })"><span class="feedback-row-main"><strong>{{ categoryLabels[item.category] }}</strong><span :class="statusClass(item.status)">{{ statusLabel(item.status) }}</span></span><span class="feedback-row-description">{{ item.description }}</span><span class="feedback-row-meta">{{ item.pagePath || '未注明页面' }} · {{ relativeDate(item.updatedAt) }}<span v-if="item.hasScreenshot"> · 有截图</span></span></button>
      <button v-if="cursor" type="button" class="button feedback-more" :disabled="loading" @click="loadMore">{{ loading ? '正在读取…' : '查看更多' }}</button>
    </section>
    <dialog v-if="selected" ref="detailDialog" class="feedback-detail-backdrop" tabindex="-1" aria-labelledby="feedback-detail-title" @keydown="handleDetailKeys" @cancel.prevent="closeDetail" @click.self="closeDetail"><section ref="detailPanel" class="feedback-detail-panel"><button class="text-link feedback-back" type="button" @click="closeDetail"><ArrowLeft :size="16" />返回反馈列表</button><div class="feedback-detail-heading"><div><div class="section-kicker">反馈 #{{ selected.feedback.id }}</div><h2 id="feedback-detail-title">{{ categoryLabels[selected.feedback.category] }}</h2></div><span :class="statusClass(selected.feedback.status)">{{ statusLabel(selected.feedback.status) }}</span></div><p class="feedback-detail-path">{{ selected.feedback.pagePath || '未注明页面' }} · {{ relativeDate(selected.feedback.createdAt) }}</p><FeedbackDiagnostics v-bind="selected.feedback" /><p v-if="error" class="feedback-error" role="alert">{{ error }}</p><p class="feedback-detail-description">{{ selected.feedback.description }}</p><button v-if="selected.feedback.hasScreenshot" type="button" class="text-link feedback-image-link" @click="loadScreenshot"><Camera :size="16" />下载附上的截图</button><h3>跟进记录</h3><div v-if="!selected.messages.length" class="feedback-empty-thread">站长看到后会在这里回复你。</div><article v-for="message in selected.messages" :key="message.id" :class="['feedback-message', 'feedback-message-' + message.authorRole.toLowerCase()]"><div><strong>{{ message.authorRole === 'ADMIN' ? '站长' : message.displayName }}</strong><time>{{ relativeDate(message.createdAt) }}</time></div><p>{{ message.body }}</p></article><form :aria-busy="sending || sendingReply" class="feedback-reply" @submit.prevent="submitReply"><label for="feedback-reply-body">继续补充</label><textarea id="feedback-reply-body" v-model="reply" class="input feedback-textarea" rows="3" maxlength="4000" placeholder="补充说明会接在同一条反馈下面"></textarea><button class="button button-primary" type="submit" :disabled="sendingReply || !reply.trim()"><LoaderCircle v-if="sendingReply" :size="16" class="spinner" /><Send v-else :size="15" />发送补充</button></form></section></dialog>
  </main>
</template>

<style scoped>
.feedback-help-entry{display:flex;justify-content:space-between;align-items:center;gap:16px;padding:17px 20px;margin-bottom:20px;min-height:64px}.feedback-help-entry>span{display:grid;gap:5px}.feedback-help-entry strong{font-size:14px;color:var(--theme-ink)}.feedback-help-entry small{font-size:12px;color:var(--theme-ink);line-height:1.7}.feedback-help-entry svg{flex-shrink:0}.feedback-auto-context{margin-top:20px;font-size:12px;color:var(--theme-ink)}.feedback-auto-context summary{cursor:pointer;min-height:44px;line-height:44px}.feedback-auto-context>p{line-height:1.8}.feedback-page{overflow-wrap:anywhere}.feedback-page .input{min-width:0;min-height:44px}.feedback-page button{min-height:44px}
.feedback-page{width:min(760px,100%);margin:auto;padding-bottom:48px}.feedback-header{margin-bottom:24px}.feedback-header h1{font-size:31px}.feedback-header p{margin-top:5px}.feedback-composer{padding:24px;margin-bottom:34px}.feedback-composer h2,.feedback-list-heading h2{margin:0 0 18px;font-size:19px}.feedback-field{display:grid;gap:7px;margin:14px 0}.feedback-field>span,.feedback-reply label{font-weight:600}.feedback-field small{color:var(--theme-muted);text-align:right}.feedback-textarea{resize:vertical;min-height:92px}.feedback-screenshot{display:flex;align-items:center;gap:12px;margin-top:17px;padding:13px;border:1px dashed var(--theme-line);border-radius:12px;color:var(--theme-ink)}.feedback-screenshot span{display:grid;flex:1}.feedback-screenshot small,.feedback-row-meta{color:var(--theme-muted);font-size:12px}.feedback-screenshot input{max-width:180px;font-size:12px}.feedback-preview{max-width:100%;max-height:220px;margin:15px auto;border-radius:12px;object-fit:contain}.feedback-send,.feedback-reply button{margin-top:16px}.feedback-list-section{display:grid;gap:11px}.feedback-list-heading,.feedback-row-main,.feedback-detail-heading,.feedback-message>div{display:flex;align-items:center;justify-content:space-between;gap:12px}.feedback-list-heading{margin-bottom:5px}.feedback-list-heading h2{margin:3px 0 0}.feedback-empty{padding:28px;display:grid;justify-items:center;color:var(--theme-muted);text-align:center}.feedback-row{width:100%;padding:16px 18px;text-align:left;display:grid;gap:7px}.feedback-row:hover{border-color:var(--theme-line)}.feedback-row-main strong{color:var(--theme-ink)}.feedback-row-description{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.feedback-row-meta{font-size:12px;color:var(--theme-muted)}.feedback-status{white-space:nowrap;padding:3px 9px;border-radius:99px;font-size:12px}.feedback-status-pending{color:var(--theme-warning);background:var(--theme-warning-soft)}.feedback-status-processing{color:var(--theme-accent);background:var(--theme-surface-soft)}.feedback-status-resolved{color:var(--theme-ink);background:var(--theme-surface-soft)}.feedback-more{justify-self:center;margin-top:8px}.feedback-error,.feedback-success{margin:12px 0;padding:10px 13px;border-radius:10px}.feedback-error{color:var(--theme-danger);background:var(--theme-danger-soft)}.feedback-success{color:var(--theme-ink);background:var(--theme-surface-soft)}.feedback-detail-backdrop{border:0;margin:0;padding:0;width:100vw;max-width:none;height:100dvh;max-height:none;position:fixed;z-index:100;inset:0;background:color-mix(in srgb, var(--theme-accent) 40%, transparent);display:flex;justify-content:flex-end}.feedback-detail-backdrop::backdrop{background:transparent}.feedback-detail-panel{width:min(540px,100%);height:100%;overflow-y:auto;background:var(--theme-surface);padding:25px clamp(18px,4vw,34px) 36px;box-shadow:-12px 0 35px rgb(174 55 43 / 13%)}.feedback-back{border:0;background:none;margin-bottom:24px}.feedback-detail-heading h2{margin:4px 0 0}.feedback-detail-path{color:var(--theme-ink);font-size:12px}.feedback-detail-description{white-space:pre-wrap;padding:14px;background:var(--theme-surface-soft);border-radius:12px}.feedback-image-link{margin-bottom:20px}.feedback-detail-panel h3{margin:24px 0 12px}.feedback-empty-thread{padding:14px;border:1px dashed var(--theme-line);border-radius:10px;color:var(--theme-muted)}.feedback-message{padding:13px 15px;margin:10px 0;background:var(--theme-surface-soft);border-radius:12px}.feedback-message-admin{background:var(--theme-surface-soft)}.feedback-message>div{font-size:13px}.feedback-message time{font-size:11px;color:var(--theme-ink)}.feedback-message p{white-space:pre-wrap;margin:8px 0 0}.feedback-reply{display:grid;gap:9px;margin-top:20px}.feedback-reply button{justify-self:end}.spinner{animation:feedback-spin 1s linear infinite}@keyframes feedback-spin{to{transform:rotate(360deg)}}@media(max-width:600px){.feedback-composer{padding:17px}.feedback-header h1{font-size:26px}.feedback-screenshot{align-items:flex-start;flex-wrap:wrap}.feedback-screenshot input{width:100%;max-width:none}.feedback-detail-panel{padding-top:19px}}
</style>
