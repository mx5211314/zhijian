<script setup lang="ts">
import AppSelect from './AppSelect.vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { LoaderCircle } from '@lucide/vue'
import BaseModal from './BaseModal.vue'
import { errorMessage } from '../lib/api'
import { randomUuid } from '../lib/crypto'
import { amountCents, centsAmount, equalShares, ledgerAccessLost, ledgerApi, ledgerConflict, ledgerToday, ledgerUncertain, type LedgerDetail, type LedgerExpense, type LedgerExpenseInput } from '../lib/ledger'
import { useAuthStore } from '../stores/auth'

const props = defineProps<{ open: boolean; ledger: LedgerDetail; expense?: LedgerExpense; archived?: boolean }>()
const emit = defineEmits<{ close: []; update: [value: LedgerDetail]; unavailable: [] }>()
const auth = useAuthStore()
const purpose = ref(''), amount = ref(''), payerId = ref(0), occurredOn = ref(''), splitMode = ref<'EQUAL' | 'CUSTOM'>('EQUAL')
const selected = ref<number[]>([]), custom = ref<Record<number, string>>({}), revision = ref(0)
const busy = ref(false), refreshing = ref(false), error = ref(''), conflict = ref(false), pending = ref<LedgerExpenseInput>()
let generation = 0
const active = computed(() => props.ledger.participants.filter(p => p.active))
const preview = computed(() => {
  const cents = amountCents(amount.value)
  if (cents === undefined || !selected.value.length) return []
  return splitMode.value === 'EQUAL' ? equalShares(cents, selected.value) : selected.value.map(userId => ({ userId, amount: centsAmount(amountCents(custom.value[userId] ?? '', true) ?? 0) }))
})
const allocated = computed(() => preview.value.reduce((sum, item) => sum + (amountCents(item.amount, true) ?? 0), 0))
watch(() => [props.open, props.expense?.id] as const, () => {
  generation++; busy.value = false; pending.value = undefined; error.value = ''; conflict.value = false
  if (!props.open) return
  const expense = props.expense
  purpose.value = expense?.purpose ?? ''; amount.value = expense?.amount ?? ''
  payerId.value = expense?.payerId ?? (active.value.some(p => p.userId === auth.user?.id) ? auth.user!.id : active.value[0]?.userId ?? 0)
  occurredOn.value = expense?.occurredOn ?? ledgerToday(); splitMode.value = expense?.splitMode ?? 'EQUAL'
  selected.value = expense ? expense.shares.map(s => s.userId) : active.value.map(p => p.userId)
  custom.value = Object.fromEntries(expense?.shares.map(s => [s.userId, s.amount]) ?? [])
  revision.value = props.ledger.revision
}, { immediate: true })
onBeforeUnmount(() => { generation++ })
async function refresh() {
  if (refreshing.value) return
  const current = generation; refreshing.value = true
  try {
    const latest = await ledgerApi.detail(props.ledger.circleId, props.ledger.id)
    if (current !== generation) return
    emit('update', latest); revision.value = latest.revision; conflict.value = false
    if (!latest.canWrite || latest.expensesLocked) error.value = '当前账本已只读或存在有效结算，请先核对最新账本。'
    else error.value = '账本已刷新，填写内容已保留，请核对后再次保存。'
  } catch (cause) { if (current === generation) { if (ledgerAccessLost(cause)) emit('unavailable'); error.value = errorMessage(cause) } }
  finally { if (current === generation) refreshing.value = false }
}
async function save() {
  if (busy.value || refreshing.value || props.archived || !props.ledger.canWrite || props.ledger.expensesLocked) return
  error.value = ''
  if (!pending.value) {
    const cents = amountCents(amount.value)
    if (!purpose.value.trim() || cents === undefined || !selected.value.length || !occurredOn.value || !payerId.value) { error.value = '请填写用途、有效金额、付款人、日期和分摊人。'; return }
    if (selected.value.some(id => !active.value.some(p => p.userId === id)) || !active.value.some(p => p.userId === payerId.value)) { error.value = '请移除已离开圈子的付款人或分摊人。'; return }
    if (splitMode.value === 'CUSTOM' && (selected.value.some(id => amountCents(custom.value[id] ?? '', true) === undefined) || allocated.value !== cents)) { error.value = '请填写每个人的分摊金额，合计必须与开销金额相同。'; return }
  }
  const payload: LedgerExpenseInput = pending.value ?? {
    purpose: purpose.value.trim(), amount: amount.value, payerId: payerId.value, occurredOn: occurredOn.value,
    splitMode: splitMode.value, shares: selected.value.map(userId => ({ userId, ...(splitMode.value === 'CUSTOM' ? { amount: custom.value[userId] } : {}) })),
    revision: revision.value, ...(props.expense ? {} : { requestKey: randomUuid() }),
  }
  const current = generation; busy.value = true
  try {
    const latest = props.expense ? await ledgerApi.editExpense(props.ledger.circleId, props.ledger.id, props.expense.id, payload) : await ledgerApi.addExpense(props.ledger.circleId, props.ledger.id, payload)
    if (current !== generation) return
    pending.value = undefined; emit('update', latest); emit('close')
  } catch (cause) {
    if (current !== generation) return
    if (ledgerAccessLost(cause)) emit('unavailable')
    conflict.value = ledgerConflict(cause); pending.value = ledgerUncertain(cause) ? payload : undefined
    error.value = pending.value ? '暂时无法确认保存结果，请重试核对；填写内容已保留。' : errorMessage(cause)
  } finally { if (current === generation) busy.value = false }
}
</script>

<template>
  <BaseModal :open="open" :title="expense ? '修改这笔开销' : '记一笔开销'" :busy="busy || refreshing" @close="emit('close')">
    <form :aria-busy="busy" class="ledger-form" @submit.prevent="save">
      <fieldset class="ledger-form" :disabled="busy || refreshing || !!pending || archived || ledger.expensesLocked || !ledger.canWrite">
        <label class="field"><span class="field-label">用途</span><input v-model="purpose" class="input" maxlength="100" placeholder="比如：第一天的晚饭" required /></label>
        <div class="ledger-form-grid"><label class="field"><span class="field-label">金额（元）</span><input v-model="amount" class="input ledger-money-input" inputmode="decimal" placeholder="0.00" maxlength="9" required /></label><label class="field"><span class="field-label">发生日期</span><input v-model="occurredOn" class="input" type="date" min="1000-01-01" max="9999-12-31" required /></label></div>
        <label class="field"><span class="field-label">付款人</span><AppSelect v-model="payerId" class="input" required><option v-for="p in ledger.participants" :key="p.userId" :value="p.userId" :disabled="!p.active">{{ p.displayName }}{{ p.active ? '' : '（已离开圈子）' }}</option></AppSelect></label>
        <fieldset><legend class="field-label">分摊方式</legend><div class="ledger-segment"><label><input v-model="splitMode" type="radio" value="EQUAL" name="ledger-split" />平均分</label><label><input v-model="splitMode" type="radio" value="CUSTOM" name="ledger-split" />自定义金额</label></div></fieldset>
        <fieldset class="ledger-people"><legend class="field-label">参与分摊（{{ selected.length }} 人）</legend>
          <div class="ledger-select-actions"><button type="button" class="text-link" @click="selected = active.map(p => p.userId)">选择全部</button><button type="button" class="text-link" @click="selected = []">清空选择</button></div>
          <div v-for="p in ledger.participants" :key="p.userId" class="ledger-share-row">
            <label class="ledger-person"><input v-model="selected" type="checkbox" :value="p.userId" :disabled="!p.active && !selected.includes(p.userId)" /><span>{{ p.displayName }}<small v-if="!p.active">已离开圈子，请取消选择</small></span></label>
            <label v-if="splitMode === 'CUSTOM' && selected.includes(p.userId)" class="ledger-custom-amount"><span class="sr-only">{{ p.displayName }}的分摊金额</span><input v-model="custom[p.userId]" :aria-label="p.displayName + '的分摊金额'" class="input" inputmode="decimal" placeholder="0.00" maxlength="9" required /><span aria-hidden="true">元</span></label>
            <span v-else-if="splitMode === 'EQUAL' && selected.includes(p.userId)" class="ledger-share-money">¥{{ preview.find(s => s.userId === p.userId)?.amount ?? '—' }}</span>
          </div>
        </fieldset>
        <p v-if="splitMode === 'CUSTOM'" class="ledger-allocation-total">已分摊 ¥{{ centsAmount(allocated) }} / ¥{{ amountCents(amount) === undefined ? '—' : centsAmount(amountCents(amount)!) }}</p>
        <p class="field-hint">{{ splitMode === 'EQUAL' ? '按所选成员平均分，余下的分按账号顺序分配，最多相差 1 分。' : '每个人的金额可以不同，也可以填 0；总和需要等于本笔开销。' }}</p>
      </fieldset>
      <p v-if="error" class="error-text" role="alert">{{ error }}</p>
      <button v-if="conflict" type="button" class="text-link" :disabled="busy || refreshing" @click="refresh">刷新账本并保留填写内容</button>
      <div class="ledger-form-actions"><button type="button" class="button" :disabled="busy || refreshing" @click="emit('close')">取消</button><button type="submit" class="button button-primary" :disabled="busy || refreshing || archived || ledger.expensesLocked || !ledger.canWrite || conflict"><LoaderCircle v-if="busy" :size="15" class="spinner" />{{ pending ? '重试并核对保存结果' : '保存开销' }}</button></div>
    </form>
  </BaseModal>
</template>
