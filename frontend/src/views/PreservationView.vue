<script setup lang="ts">
import AppSelect from '../components/AppSelect.vue'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ArrowLeft, Archive, Bell, Check, Download, LoaderCircle, LockKeyhole, ShieldCheck, Trash2, UserPlus } from '@lucide/vue'
import { useRouter } from 'vue-router'
import { api, errorMessage } from '../lib/api'
import { fullDate } from '../lib/format'
import { useAuthStore } from '../stores/auth'
import { accountRestricted } from '../lib/account-access'
import { useConfirmationStore } from '../stores/confirmation'
import type { PreservationCircle, PreservationContact, PreservationNotice, PreservationRecord, PreservationSettings } from '../types'
import PageHeader from '../components/PageHeader.vue'

const router = useRouter(), auth = useAuthStore()
const confirmation = useConfirmationStore()
const settings = ref<PreservationSettings>(), circles = ref<PreservationCircle[]>([])
const contacts = ref<PreservationContact[]>([]), requests = ref<PreservationContact[]>([])
const notices = ref<PreservationNotice[]>([]), records = ref<PreservationRecord[]>([])
const recordFilter = ref<'all' | 'saved'>('all'), recordCursor = ref<number>(), noticeCursor = ref<number>()
const username = ref(''), deleteUsername = ref(''), password = ref(''), confirmSaved = ref(false)
const exportReceipt = ref(''), busy = ref(false), loading = ref(true), error = ref(''), message = ref('')
const circlesNeedTransfer = computed(() => circles.value.filter(circle => circle.otherMembers > 0))
const deletable = computed(() => !!settings.value && circlesNeedTransfer.value.length === 0 && settings.value.state !== 'DELETED')
const recordsLoading = ref(false)
let alive = true, loadRequest = 0, recordRequest = 0
onBeforeUnmount(() => { alive = false; loadRequest++; recordRequest++ })

onMounted(() => void load())
async function load() {
  const current = ++loadRequest, recordsCurrent = ++recordRequest, scope = recordFilter.value
  loading.value = true; recordsLoading.value = false; error.value = ''
  try {
    const settingsResult = await api.preservationSettings()
    if (!alive || current !== loadRequest) return
    settings.value = settingsResult
    accountRestricted.value = settings.value.state !== 'ACTIVE'
    if (settings.value.state !== 'ACTIVE') return
    const [c, own, incoming, n, page] = await Promise.all([
      api.preservationCircles(), api.preservationContacts(),
      api.preservationContactRequests(), api.preservationNotices(), api.preservationRecords(scope),
    ])
    if (!alive || current !== loadRequest) return
    circles.value = c; contacts.value = own; requests.value = incoming
    notices.value = n.items; noticeCursor.value = n.nextCursor ?? undefined
    if (recordsCurrent === recordRequest && scope === recordFilter.value) { records.value = page.items; recordCursor.value = page.nextCursor ?? undefined }
  } catch (cause) { if (alive && current === loadRequest) error.value = errorMessage(cause) }
  finally { if (alive && current === loadRequest) loading.value = false }
}
async function saveSettings() {
  if (!settings.value || busy.value) return
  busy.value = true; error.value = ''; message.value = ''
  try {
    const s = settings.value
    settings.value = await api.updatePreservationSettings({
      revision: s.revision, remindersEnabled: s.remindersEnabled, reminderDays: s.reminderDays,
      emailReminders: s.emailReminders, notifyContacts: s.notifyContacts, retentionDays: s.retentionDays,
    })
    message.value = '保存设置已更新。'
  } catch (cause) { const reason = errorMessage(cause); await load(); error.value = reason } finally { busy.value = false }
}
async function loadMoreRecords() {
  if (!recordCursor.value || busy.value || recordsLoading.value) return
  const current = ++recordRequest, scope = recordFilter.value
  recordsLoading.value = true; error.value = ''
  try {
    const page = await api.preservationRecords(scope, recordCursor.value)
    if (!alive || current !== recordRequest || scope !== recordFilter.value) return
    records.value = [...new Map([...records.value, ...page.items].map(row => [row.id, row])).values()]
    recordCursor.value = page.nextCursor ?? undefined
  } catch (cause) { if (alive && current === recordRequest) error.value = errorMessage(cause) }
  finally { if (alive && current === recordRequest) recordsLoading.value = false }
}
async function switchFilter(value: 'all' | 'saved') {
  if (busy.value) return
  const current = ++recordRequest
  recordFilter.value = value; recordCursor.value = undefined; records.value = []
  recordsLoading.value = true; error.value = ''
  try {
    const page = await api.preservationRecords(value)
    if (!alive || current !== recordRequest || value !== recordFilter.value) return
    records.value = page.items; recordCursor.value = page.nextCursor ?? undefined
  } catch (cause) { if (alive && current === recordRequest) error.value = errorMessage(cause) }
  finally { if (alive && current === recordRequest) recordsLoading.value = false }
}
async function toggleRecord(record: PreservationRecord) {
  if (busy.value || recordsLoading.value) return
  busy.value = true
  try { const updated = await api.savePreservationRecord(record.id, !record.saved); Object.assign(record, updated); if (recordFilter.value === 'saved' && !updated.saved) records.value = records.value.filter(item => item.id !== record.id) }
  catch (cause) { error.value = errorMessage(cause) } finally { busy.value = false }
}
async function archiveCircle(circle: PreservationCircle) {
  if (busy.value) return
  const archived = circle.status !== 'ARCHIVED'
  if (!await confirmation.ask({ title: archived ? '将圈子设为只读档案' : '恢复圈子', message: archived ? '当前圈友仍可回看，普通写入和旧邀请将关闭。圈主可以恢复。' : '恢复后圈友可以继续写入。', confirmLabel: archived ? '设为只读档案' : '恢复圈子' })) return
  busy.value = true; error.value = ''
  try { if (archived) await api.archiveCircle(circle.id); else await api.restoreCircle(circle.id); circles.value = await api.preservationCircles() }
  catch (cause) { error.value = errorMessage(cause) } finally { busy.value = false }
}
async function addContact() {
  if (!username.value.trim() || busy.value) return
  busy.value = true
  try { contacts.value = await api.addPreservationContact(username.value.trim()); username.value = ''; message.value = '联系人请求已发送，对方接受前不会收到提醒。'; await refreshNotices() }
  catch (cause) { error.value = errorMessage(cause) } finally { busy.value = false }
}
async function decideContact(id: number, accepted: boolean) {
  try { requests.value = await api.decidePreservationContact(id, accepted); if (accepted) contacts.value = await api.preservationContacts() }
  catch (cause) { error.value = errorMessage(cause) }
}
async function removeContact(id: number) {
  try { await api.removePreservationContact(id); contacts.value = await api.preservationContacts(); requests.value = await api.preservationContactRequests() }
  catch (cause) { error.value = errorMessage(cause) }
}
async function refreshNotices() { const page = await api.preservationNotices(); notices.value = page.items; noticeCursor.value = page.nextCursor ?? undefined }
async function loadMoreNotices() {
  if (!noticeCursor.value || busy.value) return
  busy.value = true
  try { const page = await api.preservationNotices(noticeCursor.value); notices.value.push(...page.items); noticeCursor.value = page.nextCursor ?? undefined }
  catch (cause) { error.value = errorMessage(cause) } finally { busy.value = false }
}
async function markNoticesRead() {
  if (!notices.value.length) return
  try { await api.readPreservationNotices(notices.value[0]!.id); notices.value = notices.value.map(item => ({ ...item, read: true })) }
  catch (cause) { error.value = errorMessage(cause) }
}
async function downloadExport() {
  if (!password.value || busy.value) return
  busy.value = true; error.value = ''; message.value = ''; exportReceipt.value = ''; confirmSaved.value = false
  try {
    const result = await api.exportPreservationAccount(password.value)
    if (!result.receipt) throw new Error('导出回执缺失，请重试；不要提交删除申请。')
    exportReceipt.value = result.receipt
    const url = URL.createObjectURL(result.blob), anchor = document.createElement('a')
    anchor.href = url; anchor.download = 'between-account-export.zip'; anchor.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    message.value = '导出已生成。请打开 ZIP 核对内容并妥善保存；确认保存后，才可用这份回执申请删除。'
    password.value = ''
  } catch (cause) { error.value = errorMessage(cause) } finally { busy.value = false }
}
async function lifecycle(action: 'pause' | 'resume' | 'cancel') {
  if (!password.value || busy.value) return
  const prompts = { pause: '确定暂时停用账号吗？所有现有登录会失效，重新登录后只能恢复使用。', resume: '确定恢复账号的正常使用吗？', cancel: '确定取消永久删除申请并恢复正常使用吗？' }
  if (!await confirmation.ask({ title: action === 'pause' ? '暂时停用账号' : action === 'resume' ? '恢复账号' : '取消删除申请', message: prompts[action], confirmLabel: '确认继续', tone: action === 'pause' ? 'danger' : 'default' })) return
  busy.value = true; error.value = ''
  try {
    if (action === 'pause') await api.pausePreservationAccount(password.value)
    else if (action === 'resume') await api.resumePreservationAccount(password.value)
    else await api.cancelPreservationDeletion(password.value)
    password.value = ''
    if (action === 'pause') await leaveSession()
    else { await load(); message.value = '账号已恢复正常使用。' }
  } catch (cause) { error.value = errorMessage(cause) } finally { busy.value = false }
}
async function requestDeletion() {
  if (!password.value || !deleteUsername.value.trim() || !exportReceipt.value || !confirmSaved.value || busy.value) return
  if (!await confirmation.ask({ title: '申请永久删除', message: '永久删除申请将进入 30 天等待期。期限届满后账号资料将被清理，无法撤回已下载副本。确定继续吗？', confirmLabel: '申请永久删除', tone: 'danger' })) return
  busy.value = true; error.value = ''
  try {
    await api.requestPreservationDeletion({ currentPassword: password.value, username: deleteUsername.value.trim(), exportReceipt: exportReceipt.value, savedExport: true })
    password.value = ''; exportReceipt.value = ''; await leaveSession()
  } catch (cause) { error.value = errorMessage(cause) } finally { busy.value = false }
}
async function leaveSession() {
  try { await auth.logout() } finally {
    auth.user = null; auth.contentHidden = true
    await router.replace('/login')
  }
}
</script>

<template>
  <main class="preservation-page memory-workspace" :aria-busy="loading || busy">
    <PageHeader eyebrow="把自己的生活，好好留住" title="长期保存模式" description="管理长期未登录提醒、记录保护与账号状态。这里的设置不会改变任何圈子内容的可见权限。">
      <template #actions>
        <RouterLink v-if="settings?.state === 'ACTIVE'" to="/profile" class="button"><ArrowLeft :size="16" />我的空间</RouterLink>
        <button v-else-if="settings" class="button" :disabled="busy" @click="leaveSession">退出登录</button>
      </template>
    </PageHeader>
    <p v-if="error" class="preservation-alert preservation-error" role="alert">{{ error }}</p>
    <p v-if="message" class="preservation-alert preservation-success" role="status">{{ message }}</p>
    <div v-if="loading" class="paper-panel preservation-panel" role="status"><LoaderCircle class="spinner" :size="18" />正在读取保存设置…</div>
    <template v-else-if="settings">
      <section class="paper-panel preservation-panel" aria-labelledby="preservation-status">
        <div class="preservation-title"><span class="preservation-icon"><ShieldCheck :size="21" /></span><div><h2 id="preservation-status">账号状态</h2><p>{{ settings.state === 'ACTIVE' ? '账号正常使用中' : settings.state === 'PAUSED' ? '账号暂时停用' : settings.state === 'DELETION_PENDING' ? '永久删除申请等待中' : '账号已完成注销' }}</p></div></div>
        <p class="preservation-muted">最近活动：{{ fullDate(settings.lastActiveAt) }}<template v-if="settings.deleteAfter"> · 计划清理时间：{{ fullDate(settings.deleteAfter) }}</template></p>
        <p class="preservation-muted">暂时停用或等待删除时，登录后仅开放保存设置、资料导出、恢复或取消申请；不会自动恢复账号。</p>
      </section>
      <section v-if="settings.state === 'ACTIVE'" class="paper-panel preservation-panel" aria-labelledby="preservation-options">
        <div class="preservation-title"><span class="preservation-icon"><Bell :size="21" /></span><div><h2 id="preservation-options">长期未登录提醒</h2><p>按最近一次已认证活动计算；提醒不会向联系人泄露你的记录或身份凭据。</p></div></div>
        <label class="preservation-check"><input v-model="settings.remindersEnabled" type="checkbox" />启用站内长期未登录提醒</label>
        <label class="preservation-field">提醒间隔<AppSelect v-model.number="settings.reminderDays"><option :value="90">90 天</option><option :value="180">180 天</option><option :value="365">365 天</option></AppSelect></label>
        <label class="preservation-check"><input v-model="settings.emailReminders" type="checkbox" :disabled="!settings.emailVerified || !settings.mailAvailable" />同时发送通用邮件提醒</label>
        <p v-if="!settings.emailVerified" class="preservation-muted">需要先在账号安全中验证邮箱。<RouterLink to="/security">前往账号安全</RouterLink></p>
        <p v-else-if="!settings.mailAvailable" class="preservation-muted">站点邮件尚未配置，邮件提醒暂不可用。</p>
        <label class="preservation-check"><input v-model="settings.notifyContacts" type="checkbox" :disabled="!contacts.some(item => item.status === 'ACCEPTED')" />提醒已接受的可信联系人（仅发送通用提醒）</label>
        <label class="preservation-field">本人记录自动移入回收站<AppSelect v-model.number="settings.retentionDays"><option :value="0">关闭</option><option :value="365">满 1 年</option><option :value="1095">满 3 年</option><option :value="1825">满 5 年</option></AppSelect></label>
        <p class="preservation-muted">开启或更改周期后先等待 30 天生效。已标记保护、已归档圈子，以及有评论、补充或语音的记录不会被自动移入回收站；自动处理不会直接物理删除。</p>
        <p v-if="settings.retentionEnabledAt" class="preservation-muted">当前周期生效时间：{{ fullDate(settings.retentionEnabledAt) }}</p>
        <button class="button button-primary" :disabled="busy" @click="saveSettings"><Check :size="16" />保存设置</button>
      </section>
      <section v-if="settings.state === 'ACTIVE'" class="paper-panel preservation-panel" aria-labelledby="preserved-records">
        <div class="preservation-title"><span class="preservation-icon"><Archive :size="21" /></span><div><h2 id="preserved-records">长期保存的记录</h2><p>标记只阻止自动清理，不会公开记录或授予额外读取权限。</p></div></div>
        <div class="preservation-tabs"><button class="button" :disabled="busy" :aria-pressed="recordFilter === 'all'" @click="switchFilter('all')">本人可读记录</button><button class="button" :disabled="busy" :aria-pressed="recordFilter === 'saved'" @click="switchFilter('saved')">已标记保存</button></div>
        <p v-if="recordsLoading" class="preservation-muted" role="status" aria-busy="true">正在读取当前范围的记录…</p>
        <p v-else-if="!records.length && !error" class="preservation-muted">{{ recordFilter === 'saved' ? '还没有标记保存的记录。' : '暂时没有可显示的本人记录。' }}</p>
        <article v-for="record in records" :key="record.id" class="preservation-record"><div><strong>{{ record.title || '未命名记录' }}</strong><p>{{ record.preview }}</p><small>{{ record.circleName }} · {{ fullDate(record.updatedAt) }}</small></div><button class="button" :aria-pressed="record.saved" @click="toggleRecord(record)">{{ record.saved ? '取消保护标记' : '标记长期保存' }}</button></article>
        <button v-if="recordCursor" class="button" :disabled="busy || recordsLoading" @click="loadMoreRecords">继续加载</button>
      </section>
      <section v-if="settings.state === 'ACTIVE'" class="paper-panel preservation-panel" aria-labelledby="circle-archives">
        <div class="preservation-title"><span class="preservation-icon"><Archive :size="21" /></span><div><h2 id="circle-archives">圈子只读档案</h2><p>由圈主归档，当前圈友可回看。恢复后可继续记录。</p></div></div>
        <p v-if="!circles.length" class="preservation-muted">暂时没有由你拥有的圈子。</p>
        <ul class="preservation-list"><li v-for="circle in circles" :key="circle.id"><span>{{ circle.name }} · {{ circle.status === 'ARCHIVED' ? '只读档案' : '正常使用' }}</span><button class="button" :disabled="busy" @click="archiveCircle(circle)">{{ circle.status === 'ARCHIVED' ? '恢复圈子' : '设为只读档案' }}</button></li></ul>
      </section>
      <section v-if="settings.state === 'ACTIVE'" class="paper-panel preservation-panel" aria-labelledby="trusted-contacts">
        <div class="preservation-title"><span class="preservation-icon"><UserPlus :size="21" /></span><div><h2 id="trusted-contacts">可信联系人</h2><p>最多 3 位，只能选择有共同圈子的账号。接受后也不会获得你的内容、账号或导出权限。</p></div></div>
        <form class="preservation-contact-form" @submit.prevent="addContact"><label class="preservation-field">圈友账号<input v-model="username" maxlength="32" autocomplete="off" placeholder="输入对方账号" /></label><button class="button" type="submit" :disabled="busy || contacts.length >= 3">发送请求</button></form>
        <ul class="preservation-list"><li v-for="contact in contacts" :key="contact.id"><span>{{ contact.displayName }} · {{ contact.status === 'ACCEPTED' ? '已接受' : '等待接受' }}</span><button class="button" @click="removeContact(contact.id)">撤销</button></li></ul>
        <ul v-if="requests.length" class="preservation-list" aria-label="收到的联系人请求"><li v-for="request in requests" :key="request.id"><span>{{ request.displayName }} 请求成为可信联系人</span><span><button class="button" @click="decideContact(request.id, true)">接受</button> <button class="button" @click="decideContact(request.id, false)">拒绝</button></span></li></ul>
      </section>
      <section v-if="settings.state === 'ACTIVE'" class="paper-panel preservation-panel" aria-labelledby="preservation-notices">
        <div class="preservation-title"><span class="preservation-icon"><Bell :size="21" /></span><div><h2 id="preservation-notices">保存提醒</h2><p>这里只显示通用账号状态提醒，不包含联系人私密记录。</p></div><button v-if="notices.some(item => !item.read)" class="button" @click="markNoticesRead">全部标为已读</button></div>
        <ul v-if="notices.length" class="preservation-list"><li v-for="notice in notices" :key="notice.id" :class="{ 'preservation-unread': !notice.read }"><span>{{ notice.body }}</span><small>{{ fullDate(notice.createdAt) }}</small></li></ul><p v-else class="preservation-muted">目前没有提醒。</p>
        <button v-if="noticeCursor" class="button" :disabled="busy" @click="loadMoreNotices">继续加载提醒</button>
      </section>
      <section class="paper-panel preservation-panel" aria-labelledby="account-export">
        <div class="preservation-title"><span class="preservation-icon"><Download :size="21" /></span><div><h2 id="account-export">完整账号导出</h2><p>生成含本人当前权限范围内资料与附件的 ZIP。附件缺失或清单变化时不能用旧回执申请删除。</p></div></div>
        <p class="preservation-muted">不包含密码、验证码、恢复码、设备令牌、认证器密钥或他人正文。退出圈子后无权读取的内容不会因导出恢复权限。浏览器无法替你核验文件是否已妥善保存。</p>
        <label class="preservation-field">当前密码<input v-model="password" type="password" maxlength="72" autocomplete="current-password" /></label>
        <button class="button" :disabled="busy || !password" @click="downloadExport"><Download :size="16" />生成并下载完整 ZIP</button>
        <label v-if="exportReceipt" class="preservation-check"><input v-model="confirmSaved" type="checkbox" />我已打开 ZIP 并确认资料已保存在安全位置</label>
      </section>
      <section class="paper-panel preservation-panel preservation-danger" aria-labelledby="account-lifecycle">
        <div class="preservation-title"><span class="preservation-icon"><LockKeyhole :size="21" /></span><div><h2 id="account-lifecycle">账号生命周期</h2><p>停用将撤销旧会话；永久删除须先完成导出和等待期确认。</p></div></div>
        <template v-if="settings.state === 'ACTIVE'"><label class="preservation-field">输入当前密码<input v-model="password" type="password" maxlength="72" autocomplete="current-password" /></label><div class="preservation-actions"><button class="button" :disabled="busy || !password" @click="lifecycle('pause')">暂时停用</button></div>
          <div class="preservation-delete"><h3><Trash2 :size="17" />申请永久删除</h3><p>申请后有 30 天等待期。仍有其他成员的圈子必须先转让给圈友；相关共同内容会按既定规则保留或去标识。</p><p v-if="circlesNeedTransfer.length" class="preservation-muted">以下圈子仍有其他成员，需先处理：{{ circlesNeedTransfer.map(item => item.name).join('、') }}。<RouterLink to="/circles">前往圈子管理</RouterLink></p><template v-else><label class="preservation-field">再次输入账号 {{ auth.user?.username }}<input v-model="deleteUsername" maxlength="32" autocomplete="username" /></label><label v-if="exportReceipt" class="preservation-check"><input v-model="confirmSaved" type="checkbox" />我确认已保存刚才下载的完整 ZIP</label><button class="button button-danger" :disabled="busy || !deletable || !password || deleteUsername.trim().toLowerCase() !== auth.user?.username.toLowerCase() || !exportReceipt || !confirmSaved" @click="requestDeletion">申请永久删除并开始 30 天等待期</button></template></div>
        </template>
        <div v-else-if="settings.state === 'PAUSED'"><label class="preservation-field">当前密码<input v-model="password" type="password" maxlength="72" autocomplete="current-password" /></label><button class="button button-primary" :disabled="busy || !password" @click="lifecycle('resume')">恢复账号正常使用</button></div>
        <div v-else-if="settings.state === 'DELETION_PENDING'"><p>等待期结束前可以取消申请。取消需要当前密码。</p><label class="preservation-field">当前密码<input v-model="password" type="password" maxlength="72" autocomplete="current-password" /></label><button class="button button-primary" :disabled="busy || !password" @click="lifecycle('cancel')">取消删除申请</button></div>
        <p v-else class="preservation-muted">此账号已完成注销，不能恢复。</p>
      </section>
    </template>
  </main>
</template>

<style scoped>
.preservation-page { max-width: 900px; padding: 16px 20px 56px; }
.preservation-heading { align-items: flex-start; }
.preservation-heading > div { min-width: 0; }
.preservation-panel { padding: 24px; margin-bottom: 18px; min-width: 0; }
.preservation-panel .button { min-height: 44px; white-space: normal; overflow-wrap: anywhere; }
.preservation-record strong, .preservation-heading h1 { overflow-wrap: anywhere; }
.preservation-title { display: flex; align-items: center; gap: 13px; margin-bottom: 16px; min-width: 0; }
.preservation-title > div { flex: 1; min-width: 0; }
.preservation-title h2 { margin: 0 0 3px; font-size: 19px; }
.preservation-title p, .preservation-muted { color: var(--theme-muted); margin: 0; overflow-wrap: anywhere; }
.preservation-icon { width: 42px; height: 42px; border-radius: 50%; display: grid; place-items: center; flex: 0 0 auto; background: var(--theme-surface-soft); color: var(--theme-ink); }
.preservation-panel > .preservation-muted { margin: 10px 0 16px; }
.preservation-check { display: flex; align-items: flex-start; gap: 10px; margin: 13px 0; }
.preservation-check input { width: 19px; height: 19px; flex: 0 0 auto; accent-color: var(--theme-focus); }
.preservation-field { display: grid; gap: 6px; max-width: 440px; margin: 14px 0; font-weight: 600; }
.preservation-field input, .preservation-field select { width: 100%; min-height: 44px; border: 1px solid var(--theme-line); border-radius: 8px; padding: 9px 12px; background: var(--theme-surface); color: var(--theme-ink); }
.preservation-tabs, .preservation-actions { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0; }
.preservation-tabs button[aria-pressed="true"] { border-color: var(--theme-line); background: var(--theme-surface-soft); }
.preservation-record { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 13px 0; border-top: 1px solid var(--theme-line); }
.preservation-record > div { min-width: 0; }
.preservation-record p { margin: 4px 0; overflow-wrap: anywhere; color: var(--theme-muted); }
.preservation-record small, .preservation-list small { color: var(--theme-muted); }
.preservation-contact-form { display: flex; align-items: end; flex-wrap: wrap; gap: 12px; }
.preservation-contact-form .preservation-field { flex: 1; }
.preservation-list { list-style: none; padding: 0; margin: 12px 0; }
.preservation-list li { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; padding: 10px 0; border-top: 1px solid var(--theme-line); overflow-wrap: anywhere; }
.preservation-unread { font-weight: 700; }
.preservation-danger { border-color: color-mix(in srgb, var(--theme-danger) 35%, var(--theme-line)); }
.preservation-delete { border-top: 1px solid color-mix(in srgb, var(--theme-danger) 35%, var(--theme-line)); margin-top: 22px; padding-top: 18px; }
.preservation-delete h3 { display: flex; align-items: center; gap: 8px; color: var(--theme-danger); }
.button-danger { color: var(--theme-danger); border-color: var(--theme-danger); background: var(--theme-danger-soft); }
.preservation-alert { border-radius: 8px; padding: 12px 14px; margin: 0 0 16px; overflow-wrap: anywhere; }
.preservation-error { color: var(--theme-danger); background: var(--theme-danger-soft); }
.preservation-success { color: var(--theme-ink); background: var(--theme-surface-soft); }
@media (max-width: 600px) {
  .preservation-page { padding: 12px 13px 36px; }
  .preservation-heading { flex-direction: column; gap: 12px; margin-bottom: 18px; }
  .preservation-heading h1 { font-size: 24px; }
  .preservation-panel { padding: 17px 15px; }
  .preservation-title { align-items: flex-start; gap: 10px; }
  .preservation-title h2 { font-size: 17px; }
  .preservation-record { align-items: flex-start; flex-direction: column; }
  .preservation-record .button, .preservation-delete > .button { width: 100%; }
  .preservation-title > .button { white-space: nowrap; padding: 7px 9px; }
}
</style>
