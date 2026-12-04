<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { ArrowLeft, ArrowRight, Check, LoaderCircle, Plus, Receipt, RefreshCw } from '@lucide/vue'
import BaseModal from './BaseModal.vue'
import LedgerExpenseEditor from './LedgerExpenseEditor.vue'
import { errorMessage } from '../lib/api'
import { randomUuid } from '../lib/crypto'
import { amountCents, ledgerAccessLost, ledgerApi, ledgerConflict, ledgerUncertain, netLabel, type LedgerDetail, type LedgerExpense, type LedgerSettleInput, type LedgerTransfer } from '../lib/ledger'

const props = defineProps<{ ledger: LedgerDetail; archived?: boolean }>()
const emit = defineEmits<{ update: [value: LedgerDetail]; back: []; unavailable: [] }>()
const expenseOpen = ref(false), editing = ref<LedgerExpense>(), refreshing = ref(false), error = ref('')
const action = ref<'settle' | 'void' | 'reverse'>(), targetId = ref(0), fromId = ref(0), toId = ref(0)
const amount = ref(''), note = ref(''), confirmed = ref(false), actionRevision = ref(0)
const busy = ref(false), actionError = ref(''), conflict = ref(false), pending = ref<LedgerSettleInput>()
let generation = 0, refreshSerial = 0
const writable = computed(() => props.ledger.canWrite && !props.archived)
const activeExpenses = computed(() => props.ledger.expenses.filter(e => !e.voidedAt))
const voidedExpenses = computed(() => props.ledger.expenses.filter(e => e.voidedAt))
const actionTitle = computed(() => action.value === 'settle' ? '确认线下结清' : action.value === 'void' ? '作废这笔开销' : '撤销这条结算')
function person(id: number | null) { return props.ledger.participants.find(p => p.userId === id)?.displayName ?? '账本参与人' }
function dateTime(value: string) { return new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(value)) }
function edit(expense?: LedgerExpense) { if (!writable.value || props.ledger.expensesLocked) return; editing.value = expense; expenseOpen.value = true }
function start(kind: 'settle' | 'void' | 'reverse', id = 0, transfer?: LedgerTransfer) {
  if (!writable.value) return
  action.value = kind; targetId.value = id; fromId.value = transfer?.fromUserId ?? 0; toId.value = transfer?.toUserId ?? 0
  amount.value = transfer?.amount ?? ''; note.value = ''; confirmed.value = false; actionRevision.value = props.ledger.revision
  conflict.value = false; actionError.value = ''; pending.value = undefined
}
async function refresh() {
  if (refreshing.value || busy.value) return
  const current = generation, serial = ++refreshSerial; refreshing.value = true; error.value = ''
  try {
    const latest = await ledgerApi.detail(props.ledger.circleId, props.ledger.id)
    if (current !== generation || serial !== refreshSerial) return
    emit('update', latest)
    if (action.value && !pending.value) {
      actionRevision.value = latest.revision; conflict.value = false
      if ((action.value === 'void' && latest.expenses.find(e => e.id === targetId.value)?.voidedAt)
          || (action.value === 'reverse' && latest.settlements.find(s => s.id === targetId.value)?.reversedAt)) action.value = undefined
      else actionError.value = '账本已刷新，填写内容仍保留，请核对最新金额后再确认。'
    }
  } catch (cause) {
    if (current === generation && serial === refreshSerial) { if (ledgerAccessLost(cause)) emit('unavailable'); error.value = errorMessage(cause) }
  } finally { if (current === generation && serial === refreshSerial) refreshing.value = false }
}
async function submit() {
  if (busy.value || refreshing.value || !writable.value || !action.value || conflict.value) return
  actionError.value = ''
  if (action.value === 'settle' && !pending.value && (!confirmed.value || amountCents(amount.value) === undefined)) { actionError.value = '请填写有效结算金额，并勾选线下已经完成结算。'; return }
  if (action.value !== 'settle' && !note.value.trim()) { actionError.value = '请填写原因，方便之后核对。'; return }
  const kind = action.value, current = generation; busy.value = true
  const payload: LedgerSettleInput | undefined = kind === 'settle' ? pending.value ?? { fromUserId: fromId.value, toUserId: toId.value, amount: amount.value, note: note.value.trim(), confirmed: confirmed.value, revision: actionRevision.value, requestKey: randomUuid() } : undefined
  try {
    const latest = kind === 'settle' ? await ledgerApi.settle(props.ledger.circleId, props.ledger.id, payload!)
      : kind === 'void' ? await ledgerApi.voidExpense(props.ledger.circleId, props.ledger.id, targetId.value, actionRevision.value, note.value.trim())
      : await ledgerApi.reverse(props.ledger.circleId, props.ledger.id, targetId.value, actionRevision.value, note.value.trim())
    if (current !== generation) return
    pending.value = undefined; action.value = undefined; emit('update', latest)
  } catch (cause) {
    if (current !== generation) return
    if (ledgerAccessLost(cause)) emit('unavailable')
    conflict.value = ledgerConflict(cause); pending.value = kind === 'settle' && ledgerUncertain(cause) ? payload : undefined
    actionError.value = pending.value ? '暂时无法确认结算结果，请重试核对；同一次确认不会重复记账。' : errorMessage(cause)
  } finally { if (current === generation) busy.value = false }
}
onBeforeUnmount(() => { generation++ })
</script>

<template>
  <div class="ledger-detail">
    <div class="ledger-detail-nav"><button type="button" class="text-link" @click="emit('back')"><ArrowLeft :size="15" />全部账本</button><button type="button" class="text-link" :disabled="refreshing || busy" @click="refresh"><RefreshCw :size="14" :class="{ spinner: refreshing }" />刷新账本</button></div>
    <header class="paper-panel ledger-hero">
      <div><p class="ledger-eyebrow">相聚的每一笔，都有着落</p><h2 class="feature-title">{{ ledger.title }}</h2><p v-if="ledger.description" class="ledger-description">{{ ledger.description }}</p><p class="ledger-private-note">{{ ledger.participants.length }} 位参与人 · 人民币 · 仅参与人可见</p></div>
      <div class="ledger-hero-total"><span>共同开销</span><strong>¥{{ ledger.total }}</strong><small>{{ activeExpenses.length }} 笔有效开销</small></div>
    </header>
    <p v-if="!writable" class="ledger-notice">圈子已归档，账本和结算记录可继续查看。</p>
    <p v-if="ledger.expensesLocked && writable" class="ledger-notice">已有有效结算，开销暂时锁定。需要改账时，请先撤销全部有效结算。</p>
    <p v-if="error" class="error-text" role="alert">{{ error }}</p>
    <section class="ledger-block" aria-label="结算汇总">
      <div class="ledger-section-heading"><div><h3>每个人的账</h3><p class="field-hint">应分摊与已垫付分开列出，待结算已扣除确认过的转账。</p></div></div>
      <div class="ledger-balances">
        <article v-for="balance in ledger.balances" :key="balance.userId" class="paper-panel ledger-balance" :aria-label="person(balance.userId) + '的结算汇总'">
          <div class="ledger-balance-head"><strong>{{ person(balance.userId) }}</strong><small v-if="!ledger.participants.find(p => p.userId === balance.userId)?.active">已离开圈子</small></div>
          <dl><div><dt>应分摊</dt><dd>¥{{ balance.owed }}</dd></div><div><dt>已垫付</dt><dd>¥{{ balance.paid }}</dd></div><div v-if="balance.sent !== '0.00'"><dt>已转出</dt><dd>¥{{ balance.sent }}</dd></div><div v-if="balance.received !== '0.00'"><dt>已收到</dt><dd>¥{{ balance.received }}</dd></div></dl>
          <p class="ledger-net" :class="{ 'ledger-net-debt': balance.net.startsWith('-') }">{{ netLabel(balance.net) }}</p>
        </article>
      </div>
    </section>
    <section class="paper-panel ledger-transfers" aria-label="结清建议">
      <div class="ledger-section-heading"><div><h3>{{ ledger.transfers.length ? '这样结算，就清楚了' : activeExpenses.length ? '大家的账已平' : '记下第一笔，再一起分' }}</h3><p class="field-hint">仅记录线下结算结果，不会发起付款。</p></div><Check v-if="!ledger.transfers.length && activeExpenses.length" :size="21" /></div>
      <div v-for="transfer in ledger.transfers" :key="transfer.fromUserId + ':' + transfer.toUserId" class="ledger-transfer">
        <p><span>{{ person(transfer.fromUserId) }}</span><ArrowRight :size="15" aria-label="转给" /><span>{{ person(transfer.toUserId) }}</span><strong>¥{{ transfer.amount }}</strong></p>
        <button v-if="transfer.canConfirm && writable" type="button" class="button button-small" @click="start('settle', 0, transfer)">确认线下结清</button>
      </div>
    </section>
    <section class="ledger-block" aria-label="开销明细">
      <div class="ledger-section-heading"><div><h3><Receipt :size="17" />开销明细</h3><p class="field-hint">付款人、分摊人和每个人的金额都可以展开核对。</p></div><button v-if="writable && !ledger.expensesLocked" type="button" class="button button-primary" @click="edit()"><Plus :size="15" />记一笔</button></div>
      <p v-if="!activeExpenses.length" class="ledger-inline-empty">还没有有效开销。饭钱、车费、住宿，都可以记在这里。</p>
      <article v-for="expense in activeExpenses" :key="expense.id" class="paper-panel ledger-expense" :aria-label="expense.purpose + '的开销明细'">
        <div class="ledger-expense-top"><div><h4>{{ expense.purpose }}</h4><p>{{ expense.occurredOn }} · {{ person(expense.payerId) }}付款</p></div><strong>¥{{ expense.amount }}</strong></div>
        <details><summary>{{ expense.splitMode === 'EQUAL' ? '平均分' : '自定义金额' }} · {{ expense.shares.length }} 人分摊</summary><ul class="ledger-share-list"><li v-for="share in expense.shares" :key="share.userId"><span>{{ person(share.userId) }}</span><span>¥{{ share.amount }}</span></li></ul><p class="field-hint">{{ person(expense.recordedBy) }}记录于 {{ dateTime(expense.createdAt) }}<template v-if="expense.updatedAt !== expense.createdAt"> · 已修改 {{ dateTime(expense.updatedAt) }}</template></p></details>
        <div v-if="expense.canManage && writable" class="ledger-row-actions"><button type="button" class="text-link" @click="edit(expense)">修改</button><button type="button" class="text-link" @click="start('void', expense.id)">作废</button></div>
      </article>
      <details v-if="voidedExpenses.length" class="ledger-history"><summary>作废的开销（{{ voidedExpenses.length }}）</summary><article v-for="expense in voidedExpenses" :key="expense.id" class="paper-panel ledger-expense"><div class="ledger-expense-top"><h4>{{ expense.purpose }}</h4><span>¥{{ expense.amount }} · 已作废</span></div><p class="field-hint">{{ person(expense.voidedBy) }}于 {{ dateTime(expense.voidedAt!) }}作废：{{ expense.voidReason }}</p><details><summary>原分摊记录</summary><ul class="ledger-share-list"><li v-for="share in expense.shares" :key="share.userId"><span>{{ person(share.userId) }}</span><span>¥{{ share.amount }}</span></li></ul></details></article></details>
    </section>
    <section class="ledger-block" aria-label="结算记录">
      <div class="ledger-section-heading"><div><h3>结算记录</h3><p class="field-hint">保留确认人和时间，撤销后也能查到原记录。时间按北京时间显示。</p></div></div>
      <p v-if="!ledger.settlements.length" class="ledger-inline-empty">还没有手动确认的结算。</p>
      <article v-for="record in ledger.settlements" :key="record.id" class="paper-panel ledger-settlement">
        <div class="ledger-expense-top"><h4>{{ person(record.fromUserId) }} → {{ person(record.toUserId) }}</h4><strong>¥{{ record.amount }}</strong></div>
        <p class="field-hint">{{ person(record.confirmedBy) }}于 {{ dateTime(record.confirmedAt) }}确认线下结清</p><p v-if="record.note" class="ledger-record-note">{{ record.note }}</p>
        <p v-if="record.reversedAt" class="ledger-reversed">已撤销 · {{ person(record.reversedBy) }} · {{ dateTime(record.reversedAt) }}<br />{{ record.reverseReason }}</p>
        <button v-if="record.canReverse && writable" type="button" class="text-link mt-3" @click="start('reverse', record.id)">撤销这条结算</button>
      </article>
    </section>
  </div>
  <LedgerExpenseEditor :open="expenseOpen" :ledger="ledger" :expense="editing" :archived="archived" @close="expenseOpen = false" @update="emit('update', $event)" @unavailable="emit('unavailable')" />
  <BaseModal :open="!!action" :title="actionTitle" :busy="busy || refreshing" @close="action = undefined">
    <form :aria-busy="busy" class="ledger-form" @submit.prevent="submit">
      <fieldset class="ledger-form" :disabled="busy || refreshing || !!pending || !writable">
        <template v-if="action === 'settle'"><p class="ledger-confirm-people">{{ person(fromId) }} <ArrowRight :size="17" /> {{ person(toId) }}</p><label class="field"><span class="field-label">本次结算金额（元）</span><input v-model="amount" class="input ledger-money-input" inputmode="decimal" maxlength="9" required /></label><label class="field"><span class="field-label">说明（可选）</span><textarea v-model="note" class="input" maxlength="300" rows="2" placeholder="比如：线下已核对收到" /></label><label class="ledger-person ledger-confirm-check"><input v-model="confirmed" type="checkbox" required /><span>我已核对，双方已在线下完成这笔结算</span></label><p class="field-hint">可以只结算一部分。确认会保留记录和操作人，不会发起支付。</p></template>
        <template v-else><p class="field-hint">{{ action === 'void' ? '作废后不再计入分摊，原开销与分摊记录会保留。' : '撤销后恢复对应待付与待收，原确认记录会保留。' }}</p><label class="field"><span class="field-label">{{ action === 'void' ? '作废原因' : '撤销原因' }}</span><textarea v-model="note" class="input" maxlength="300" rows="3" required /></label></template>
      </fieldset>
      <p v-if="actionError" class="error-text" role="alert">{{ actionError }}</p><p v-if="error" class="error-text" role="alert">{{ error }}</p>
      <button v-if="conflict" type="button" class="text-link" :disabled="busy || refreshing" @click="refresh">刷新账本并保留填写内容</button>
      <div class="ledger-form-actions"><button type="button" class="button" :disabled="busy || refreshing" @click="action = undefined">取消</button><button type="submit" class="button button-primary" :disabled="busy || refreshing || !writable || conflict"><LoaderCircle v-if="busy" class="spinner" :size="15" />{{ pending ? '重试并核对结算结果' : action === 'settle' ? '确认并保留记录' : action === 'void' ? '确认作废' : '确认撤销' }}</button></div>
    </form>
  </BaseModal>
</template>
