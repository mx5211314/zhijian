<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { ArrowRight, BookOpen, LoaderCircle, Plus, Users } from '@lucide/vue'
import { errorMessage } from '../lib/api'
import { randomUuid } from '../lib/crypto'
import { ledgerApi, ledgerAccessLost, ledgerUncertain, netLabel, type LedgerDetail, type LedgerSummary } from '../lib/ledger'
import { useAuthStore } from '../stores/auth'
import type { Member } from '../types'
import BaseModal from './BaseModal.vue'
import LedgerDetailPanel from './LedgerDetailPanel.vue'
import '../styles/ledger.css'

const props = defineProps<{ circleId: number; archived?: boolean }>()
const auth = useAuthStore()
const items = ref<LedgerSummary[]>([]), detail = ref<LedgerDetail>(), cursor = ref<number>()
const loading = ref(false), opening = ref(false), error = ref(''), retryMore = ref(false)
const editor = ref(false), busy = ref(false), formError = ref(''), memberLoading = ref(false)
const members = ref<Pick<Member, 'user' | 'role'>[]>([]), title = ref(''), description = ref(''), participantIds = ref<number[]>([])
const pending = ref<{ title: string; description: string; participantIds: number[]; requestKey: string }>()
let generation = 0, listSerial = 0, detailSerial = 0
let controller: AbortController | undefined

function unavailable() { detail.value = undefined; items.value = []; cursor.value = undefined; editor.value = false; error.value = '账本已不可访问，请确认圈子成员资格或屏蔽设置后重试。' }
async function load(more = false) {
  const current = generation, serial = ++listSerial
  loading.value = true; error.value = ''; retryMore.value = more
  try {
    const page = await ledgerApi.list(props.circleId, more ? cursor.value : undefined, controller?.signal)
    if (current !== generation || serial !== listSerial) return
    items.value = more ? [...new Map([...items.value, ...page.items].map(item => [item.id, item])).values()] : page.items
    cursor.value = page.nextCursor ?? undefined
  } catch (cause) {
    if (current !== generation || serial !== listSerial) return
    if (ledgerAccessLost(cause)) unavailable()
    error.value = errorMessage(cause)
  } finally { if (current === generation && serial === listSerial) loading.value = false }
}
async function open(id: number) {
  const current = generation, serial = ++detailSerial
  opening.value = true; error.value = ''
  try {
    const result = await ledgerApi.detail(props.circleId, id, controller?.signal)
    if (current === generation && serial === detailSerial) detail.value = result
  } catch (cause) {
    if (current === generation && serial === detailSerial) {
      if (ledgerAccessLost(cause)) unavailable()
      error.value = errorMessage(cause)
    }
  } finally { if (current === generation && serial === detailSerial) opening.value = false }
}
async function createOpen() {
  if (props.archived || busy.value) return
  title.value = ''; description.value = ''; participantIds.value = auth.user ? [auth.user.id] : []
  pending.value = undefined; members.value = []; formError.value = ''; editor.value = true; memberLoading.value = true
  const current = generation
  try {
    const result = await ledgerApi.members(props.circleId, controller?.signal)
    if (current === generation) members.value = auth.user
      ? [{ user: auth.user, role: 'MEMBER' }, ...result.filter(m => m.user.id !== auth.user!.id)]
      : result
  } catch (cause) { if (current === generation) formError.value = errorMessage(cause) }
  finally { if (current === generation) memberLoading.value = false }
}
async function create() {
  if (busy.value || props.archived || !auth.user) return
  formError.value = ''
  if (!pending.value && (!title.value.trim() || !participantIds.value.includes(auth.user.id) || participantIds.value.length > 50)) {
    formError.value = '请填写名称并选择 1–50 位参与人，包含你自己。'; return
  }
  const payload = pending.value ?? { title: title.value.trim(), description: description.value.trim(), participantIds: [...participantIds.value], requestKey: randomUuid() }
  busy.value = true; const current = generation
  try {
    const result = await ledgerApi.create(props.circleId, payload)
    if (current !== generation) return
    pending.value = undefined; editor.value = false; detail.value = result
  } catch (cause) {
    if (current !== generation) return
    if (ledgerAccessLost(cause)) unavailable()
    pending.value = ledgerUncertain(cause) ? payload : undefined
    formError.value = pending.value ? '暂时无法确认创建结果，请重试核对；不会重复创建账本。' : errorMessage(cause)
  } finally { if (current === generation) busy.value = false }
}
function back() { detail.value = undefined; void load() }
watch(() => props.circleId, () => {
  generation++; controller?.abort(); controller = new AbortController()
  items.value = []; detail.value = undefined; cursor.value = undefined; editor.value = false; busy.value = false; opening.value = false
  void load()
}, { immediate: true })
watch(() => props.archived, archived => { if (archived) editor.value = false })
onBeforeUnmount(() => { generation++; controller?.abort() })
</script>

<template>
  <section class="circle-ledgers" aria-label="聚会与旅行账本">
    <LedgerDetailPanel v-if="detail" :key="circleId + ':' + detail.id" :ledger="detail" :archived="archived" @update="detail = $event" @back="back" @unavailable="unavailable" />
    <template v-else>
      <div class="ledger-section-heading">
        <div><p class="ledger-eyebrow">一起出发，账也算清楚</p><h2 class="feature-title"><BookOpen :size="20" />聚会与旅行账本</h2><p class="field-hint">谁先垫了钱、哪些人一起分，记在同一本里。</p></div>
        <button v-if="!archived" type="button" class="button button-primary" @click="createOpen"><Plus :size="16" />新建账本</button>
      </div>
      <p class="ledger-private-note">仅账本参与人可见 · 人民币记账 · 线下结算后手动确认</p>
      <p v-if="error" class="error-text mt-4" role="alert">{{ error }} <button type="button" class="text-link" @click="load(retryMore)">重新加载</button></p>
      <p :aria-busy="loading" v-if="loading || opening" class="loading" role="status"><LoaderCircle class="spinner" :size="18" />{{ opening ? '正在打开账本…' : '正在查看账本…' }}</p>
      <div class="ledger-list">
        <button v-for="item in items" :key="item.id" type="button" class="paper-panel ledger-card" :disabled="opening" @click="open(item.id)">
          <div class="ledger-card-top"><span class="ledger-icon"><BookOpen :size="21" /></span><span class="ledger-badge">{{ item.expenseCount === 0 ? '还没记开销' : item.settled ? '已平账' : '待结算' }}</span></div>
          <h3>{{ item.title }}</h3><p v-if="item.description" class="ledger-card-description">{{ item.description }}</p>
          <p class="ledger-card-total"><small>共同开销</small><strong>¥{{ item.total }}</strong></p>
          <div class="ledger-card-bottom"><span><Users :size="13" />{{ item.participantCount }} 人 · {{ item.expenseCount }} 笔</span><span>{{ netLabel(item.myNet) }}<ArrowRight :size="14" /></span></div>
        </button>
      </div>
      <div v-if="!loading && !error && !items.length" class="paper-panel ledger-empty"><BookOpen :size="32" /><h3>下一次相聚，从这里记起</h3><p>聚餐、短途出游或一场旅行，选好参与人，就能开始记账。</p><button v-if="!archived" type="button" class="button" @click="createOpen">创建第一本账本</button></div>
      <button v-if="cursor" type="button" class="button mt-4" :disabled="loading" @click="load(true)">查看更多账本</button>
    </template>
  </section>
  <BaseModal :open="editor" title="新建聚会与旅行账本" :busy="busy" @close="editor = false">
    <form :aria-busy="busy" class="ledger-form" @submit.prevent="create">
      <fieldset :disabled="busy || !!pending" class="ledger-form">
        <label class="field"><span class="field-label">账本名称</span><input v-model="title" class="input" maxlength="80" placeholder="比如：周末去海边" required /></label>
        <label class="field"><span class="field-label">说明（可选）</span><textarea v-model="description" class="input" maxlength="500" rows="2" placeholder="哪一次聚会，或这次旅行的约定" /></label>
        <fieldset class="ledger-people"><legend class="field-label">参与人（{{ participantIds.length }}/50）</legend>
          <p :aria-busy="memberLoading" v-if="memberLoading" class="field-hint" role="status">正在查看圈友…</p>
          <label v-for="member in members" :key="member.user.id" class="ledger-person"><input v-model="participantIds" type="checkbox" :value="member.user.id" :disabled="member.user.id === auth.user?.id" /><span>{{ member.user.displayName }}{{ member.user.id === auth.user?.id ? '（我）' : '' }}</span></label>
        </fieldset>
        <p class="field-hint">参与名单创建后固定，每笔开销可以只选部分人分摊。首版使用人民币。</p>
      </fieldset>
      <p v-if="formError" class="error-text" role="alert">{{ formError }}</p>
      <div class="ledger-form-actions"><button type="button" class="button" :disabled="busy" @click="editor = false">取消</button><button type="submit" class="button button-primary" :disabled="busy || memberLoading || !members.length"><LoaderCircle v-if="busy" class="spinner" :size="15" />{{ pending ? '重试并核对创建结果' : '创建账本' }}</button></div>
    </form>
  </BaseModal>
</template>
