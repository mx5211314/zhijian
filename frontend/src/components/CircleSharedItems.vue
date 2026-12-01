<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ArrowLeft, Camera, Check, Handshake, LoaderCircle, Package, Pencil, Plus, Search, Trash2 } from '@lucide/vue'
import { api, errorMessage } from '../lib/api'
import { randomUuid } from '../lib/crypto'
import { fullDate, relativeDate } from '../lib/format'
import {
  sharedItems, itemStatus, loanStatus, handoverKind, itemToday, itemDateProblem, sharedItemPhotoProblem,
  sharedItemAccessLost, sharedItemConflict, type SharedItem, type SharedItemDetail, type ItemLoan,
} from '../lib/shared-items'
import type { Member } from '../types'
import { useAuthStore } from '../stores/auth'
import { useSpaceStore } from '../stores/space'
import { useConfirmationStore } from '../stores/confirmation'
import BaseModal from './BaseModal.vue'
import SharedItemNotices from './SharedItemNotices.vue'
import '../styles/shared-items.css'

const props = defineProps<{ circleId: number; archived?: boolean; initialId?: number }>()
const auth = useAuthStore(), space = useSpaceStore(), confirmation = useConfirmationStore()
const items = ref<SharedItem[]>([]), cursor = ref<number>(), filter = ref('all'), search = ref('')
const loading = ref(false), opening = ref(false), error = ref(''), detailError = ref(''), detail = ref<SharedItemDetail>(), selected = ref<number>()
const editor = ref<'create' | 'edit' | 'apply' | 'OUT' | 'RETURN' | 'extend'>(), formError = ref(''), busy = ref(false), stale = ref(false)
const name = ref(''), description = ref(''), custodianId = ref<number>(), members = ref<Member[]>([]), membersLoading = ref(false)
const note = ref(''), startsOn = ref(itemToday()), dueOn = ref(itemToday()), files = ref<File[]>([]), replacePhotos = ref(false), loan = ref<ItemLoan>()
const previews = ref<string[]>([])
const writable = computed(() => !props.archived && (!detail.value || detail.value.item.writable))
const editorTitle = computed(() => ({ create: '登记共享物品', edit: '编辑物品', apply: '申请借用', OUT: '记录借出交接', RETURN: '记录归还交接', extend: '延长归还时间' }[editor.value ?? 'create']))
let generation = 0, listSerial = 0, detailSerial = 0, requestKey = '', payloadKey = ''
let listController: AbortController | undefined, detailController: AbortController | undefined
function clearPrivate() {
  generation++; listSerial++; detailSerial++; listController?.abort(); detailController?.abort()
  items.value = []; cursor.value = undefined; detail.value = undefined; selected.value = undefined
  editor.value = undefined; members.value = []; files.value = []; loading.value = false; opening.value = false
  busy.value = false; membersLoading.value = false; releasePreviews()
}
function releasePreviews() { previews.value.forEach(url => URL.revokeObjectURL(url)); previews.value = [] }
async function load(more = false) {
  const current = generation, request = ++listSerial
  listController?.abort(); listController = new AbortController()
  loading.value = true; error.value = ''
  try {
    const result = await sharedItems.list(props.circleId, { filter: filter.value, search: search.value, cursor: more ? cursor.value : undefined }, listController.signal)
    if (current !== generation || request !== listSerial) return
    items.value = more ? [...items.value, ...result.items] : result.items
    cursor.value = result.nextCursor ?? undefined
  } catch (cause) {
    if (current !== generation || request !== listSerial) return
    if (sharedItemAccessLost(cause)) clearPrivate()
    error.value = errorMessage(cause)
  } finally { if (current === generation && request === listSerial) loading.value = false }
}
async function open(id: number) {
  const current = generation, request = ++detailSerial
  selected.value = id; detail.value = undefined; detailError.value = ''; opening.value = true
  detailController?.abort(); detailController = new AbortController()
  try {
    const result = await sharedItems.detail(props.circleId, id, detailController.signal)
    if (current === generation && request === detailSerial) { detail.value = result; stale.value = false }
  } catch (cause) {
    if (current !== generation || request !== detailSerial) return
    if (sharedItemAccessLost(cause)) { clearPrivate(); error.value = errorMessage(cause) }
    else detailError.value = errorMessage(cause)
  } finally { if (current === generation && request === detailSerial) opening.value = false }
}
function back() { detailSerial++; detailController?.abort(); selected.value = undefined; detail.value = undefined; detailError.value = ''; opening.value = false }
async function start(mode: NonNullable<typeof editor.value>, row?: ItemLoan) {
  if (!writable.value || busy.value) return
  const current = generation
  formError.value = ''; stale.value = false; loan.value = row; note.value = ''; files.value = []; releasePreviews()
  replacePhotos.value = false; requestKey = randomUuid(); payloadKey = ''
  startsOn.value = itemToday(); dueOn.value = row?.dueOn ?? itemToday()
  name.value = mode === 'edit' ? detail.value?.item.name ?? '' : ''
  description.value = mode === 'edit' ? detail.value?.item.description ?? '' : ''
  custodianId.value = mode === 'edit' ? detail.value?.item.custodian.id : auth.user?.id
  editor.value = mode
  if (mode === 'create' || mode === 'edit') {
    membersLoading.value = true
    try {
      const result = await api.members(props.circleId)
      if (current === generation && editor.value === mode) members.value = result
    } catch (cause) { if (current === generation) { formError.value = errorMessage(cause); if (sharedItemAccessLost(cause)) clearPrivate() } }
    finally { if (current === generation) membersLoading.value = false }
  }
}
function chooseFiles(event: Event) {
  const selected = Array.from((event.target as HTMLInputElement).files ?? [])
  formError.value = sharedItemPhotoProblem(selected)
  files.value = []; releasePreviews()
  if (formError.value) { (event.target as HTMLInputElement).value = ''; return }
  files.value = selected; previews.value = selected.map(file => URL.createObjectURL(file)); replacePhotos.value = true
}
function closeEditor() { if (!busy.value) { editor.value = undefined; files.value = []; releasePreviews() } }
async function refreshAfterWrite(id?: number) {
  await load()
  if (id && selected.value === id) await open(id)
}
async function submit() {
  if (busy.value || !editor.value || !writable.value || stale.value) return
  const mode = editor.value, current = generation, circleId = props.circleId, item = detail.value?.item, target = loan.value
  formError.value = sharedItemPhotoProblem(files.value)
  if (formError.value) return
  if ((mode === 'create' || mode === 'edit') && (!name.value.trim() || !custodianId.value)) { formError.value = '请填写物品名称并选择保管人。'; return }
  if (mode === 'apply' && (formError.value = itemDateProblem(startsOn.value, dueOn.value))) return
  if (['OUT', 'RETURN', 'extend'].includes(mode) && !note.value.trim()) { formError.value = '请填写交接或延期说明。'; return }
  if (mode === 'extend' && target && (dueOn.value <= target.dueOn || dueOn.value < itemToday())) { formError.value = '新的归还日期需晚于原日期，且不能早于今天。'; return }
  const signature = JSON.stringify([mode, name.value, description.value, custodianId.value, startsOn.value, dueOn.value, note.value, files.value.map(f => [f.name, f.size, f.lastModified])])
  if (payloadKey && signature !== payloadKey) requestKey = randomUuid()
  payloadKey = signature
  busy.value = true
  let saved = false, resultId = item?.id
  try {
    if (mode === 'create' || mode === 'edit') {
      const data = { name: name.value.trim(), description: description.value.trim(), custodianId: custodianId.value! }
      const result = mode === 'create'
        ? await sharedItems.create(circleId, { ...data, requestKey }, files.value)
        : await sharedItems.edit(circleId, item!.id, { ...data, revision: item!.revision, replacePhotos: replacePhotos.value }, files.value)
      resultId = result.id
    } else if (mode === 'apply') await sharedItems.apply(circleId, item!.id, { startsOn: startsOn.value, dueOn: dueOn.value, note: note.value.trim(), requestKey })
    else if (mode === 'extend') await sharedItems.extend(circleId, item!.id, target!, { dueOn: dueOn.value, note: note.value.trim() })
    else await sharedItems.handover(circleId, item!.id, target!.id, { kind: mode, note: note.value.trim(), revision: target!.revision, requestKey }, files.value)
    saved = true
    if (current !== generation) return
    editor.value = undefined; files.value = []; releasePreviews()
    space.message(mode === 'RETURN' ? '已确认归还，物品可以再次借用了' : mode === 'OUT' ? '借出交接已登记' : mode === 'apply' ? '申请已送给物主' : mode === 'extend' ? '归还日期已延长' : '物品已保存')
    selected.value = resultId
    await refreshAfterWrite(resultId)
  } catch (cause) {
    if (current !== generation) return
    if (sharedItemAccessLost(cause)) { clearPrivate(); error.value = errorMessage(cause) }
    else if (saved) detailError.value = '已保存，刷新失败，请重新加载详情。'
    else { formError.value = errorMessage(cause); if (sharedItemConflict(cause)) stale.value = true }
  } finally { if (current === generation) busy.value = false }
}
async function action(row: ItemLoan, kind: 'approve' | 'reject' | 'cancel') {
  if (!detail.value || !writable.value || busy.value || stale.value) return
  const current = generation, circleId = props.circleId, id = detail.value.item.id
  busy.value = true; detailError.value = ''
  try {
    if (kind === 'cancel') await sharedItems.cancel(circleId, id, row)
    else await sharedItems.decide(circleId, id, row, kind === 'approve')
    if (current !== generation) return
    space.message(kind === 'approve' ? '已同意，请在交接时登记借出' : kind === 'reject' ? '已拒绝这次申请' : '借用已取消')
    await refreshAfterWrite(id)
  } catch (cause) {
    if (current !== generation) return
    detailError.value = errorMessage(cause)
    if (sharedItemAccessLost(cause)) { clearPrivate(); error.value = errorMessage(cause) }
    else if (sharedItemConflict(cause)) stale.value = true
  } finally { if (current === generation) busy.value = false }
}
async function remove() {
  if (!detail.value || busy.value) return
  const current = generation, circleId = props.circleId, item = detail.value.item
  if (!await confirmation.ask({ title: '移除共享物品', message: '确认移除“' + item.name + '”？有待处理申请或借用时无法移除。', confirmLabel: '移除物品', tone: 'danger' }) || current !== generation) return
  busy.value = true
  try { await sharedItems.remove(circleId, item.id, item.revision); if (current !== generation) return; back(); await load(); space.message('物品已移除') }
  catch (cause) { if (current === generation) { detailError.value = errorMessage(cause); if (sharedItemAccessLost(cause)) { clearPrivate(); error.value = errorMessage(cause) } } }
  finally { if (current === generation) busy.value = false }
}
watch(() => props.circleId, () => {
  generation++; listSerial++; detailSerial++; listController?.abort(); detailController?.abort(); clearPrivate()
  busy.value = false; opening.value = false; membersLoading.value = false; filter.value = 'all'; search.value = ''; error.value = ''; detailError.value = ''
  void load(); if (props.initialId) void open(props.initialId)
}, { immediate: true })
watch([filter, search], () => { items.value = []; cursor.value = undefined; void load() })
watch(() => props.initialId, id => { if (id) void open(id) })
watch(() => props.archived, archived => { if (archived && !busy.value) closeEditor() })
onBeforeUnmount(() => { generation++; listController?.abort(); detailController?.abort(); releasePreviews() })
</script>
<template>
  <section class="shared-items" aria-label="共享物品与借还">
    <header class="shared-heading">
      <div><div class="section-kicker">SHARE & CARE</div><h2>共享物品与借还</h2><p>把闲置借给朋友，也把每次交接记清楚。</p></div>
      <button v-if="!archived" type="button" class="button button-primary" :disabled="busy" @click="start('create')"><Plus :size="16" />登记物品</button>
    </header>
    <p v-if="archived" class="shared-readonly">圈子已归档，借还记录仍可查看；恢复圈子后可继续操作。</p>
    <SharedItemNotices :circle-id="circleId" compact :key="circleId + ':' + (detail?.item.revision ?? 0) + ':' + (detail?.loans[0]?.revision ?? 0)" />
    <div v-if="!selected" class="shared-toolbar">
      <div class="shared-filters" role="group" aria-label="物品筛选">
        <button v-for="(label, key) in { all: '全部物品', available: '现在可借', mine: '我登记的', borrowed: '我的借用' }" :key="key" type="button" :aria-pressed="filter === key" :class="{ selected: filter === key }" @click="filter = key">{{ label }}</button>
      </div>
      <label class="shared-search"><Search :size="16" aria-hidden="true" /><input v-model="search" type="search" maxlength="80" aria-label="搜索物品" placeholder="找相机、书、露营装备…" /></label>
    </div>
    <p v-if="error" class="shared-error" role="alert">{{ error }}<button type="button" class="text-link" :disabled="loading" @click="load()">重新加载</button></p>
    <template v-if="selected">
      <button type="button" class="text-link mb-4" :disabled="busy" @click="back"><ArrowLeft :size="15" />返回物品架</button>
      <p v-if="opening" role="status" class="loading"><LoaderCircle class="spinner" :size="18" />正在查看借还记录…</p>
      <p v-if="detailError" class="shared-error" role="alert">{{ detailError }}<button v-if="selected" type="button" class="text-link" :disabled="busy" @click="open(selected)">刷新详情</button></p>
      <template v-if="detail">
        <article class="shared-detail">
          <div class="shared-detail-cover"><img v-if="detail.item.photos[0]" :src="detail.item.photos[0].url" :alt="detail.item.name" /><Package v-else :size="50" :stroke-width="1" aria-hidden="true" /></div>
          <div><span class="shared-status" :data-status="detail.item.status">{{ itemStatus[detail.item.status] }}</span><h3>{{ detail.item.name }}</h3>
            <p class="shared-description">{{ detail.item.description || '暂时没有补充说明。' }}</p>
            <p class="shared-person">物主 {{ detail.item.owner.displayName }}<span>·</span>保管人 {{ detail.item.custodian.displayName }}</p>
            <div class="shared-actions"><button v-if="detail.item.canApply" type="button" class="button button-primary" :disabled="busy || stale" @click="start('apply')"><Handshake :size="16" />申请借用</button>
              <button v-if="detail.item.canManage" type="button" class="button" :disabled="busy" @click="start('edit')"><Pencil :size="14" />编辑物品</button>
              <button v-if="detail.item.canManage" type="button" class="icon-button" aria-label="移除物品" :disabled="busy" @click="remove"><Trash2 :size="16" /></button></div>
          </div>
          <div v-if="detail.item.photos.length > 1" class="shared-extra-photos"><img v-for="photo in detail.item.photos.slice(1)" :key="photo.id" :src="photo.url" :alt="detail.item.name + '的细节'" loading="lazy" /></div>
        </article>
        <div class="shared-record-heading"><h3>借用与交接</h3><span>申请人、物主和保管人可见</span></div>
        <p v-if="!detail.loans.length" class="shared-empty-small">还没有你可以查看的借用记录。借出前先提交申请，收到后再确认归还。</p>
        <article v-for="row in detail.loans" :key="row.id" class="shared-loan">
          <div class="shared-loan-top"><strong>{{ row.borrower.displayName }} 的借用</strong><span class="shared-status" :data-status="row.overdue ? 'OVERDUE' : row.status">{{ row.overdue ? '已到期 · 待归还' : loanStatus[row.status] }}</span></div>
          <p class="shared-loan-dates">{{ fullDate(row.startsOn) }} 借用 <span>→</span> {{ fullDate(row.dueOn) }} 归还</p><p v-if="row.note" class="shared-description">{{ row.note }}</p>
          <div v-if="!archived" class="shared-actions">
            <button v-if="row.canDecide" type="button" class="button button-primary button-small" :disabled="busy || stale" @click="action(row, 'approve')"><Check :size="14" />同意借用</button>
            <button v-if="row.canDecide" type="button" class="button button-small" :disabled="busy || stale" @click="action(row, 'reject')">拒绝申请</button>
            <button v-if="row.canCancel" type="button" class="text-link" :disabled="busy || stale" @click="action(row, 'cancel')">{{ row.status === 'PENDING' ? '撤回申请' : '取消借用' }}</button>
            <button v-if="row.canHandover" type="button" class="button button-primary button-small" :disabled="busy || stale" @click="start('OUT', row)">记录借出交接</button>
            <button v-if="row.canReturn" type="button" class="button button-primary button-small" :disabled="busy || stale" @click="start('RETURN', row)">确认归还交接</button>
            <button v-if="row.canExtend" type="button" class="button button-small" :disabled="busy || stale" @click="start('extend', row)">延长归还时间</button>
          </div>
          <ol class="shared-history"><li v-for="event in detail.handovers.filter(h => h.loanId === row.id)" :key="event.id"><div class="shared-history-marker"></div><div><strong>{{ handoverKind[event.kind] }}</strong><small>{{ event.actor.displayName }} · {{ relativeDate(event.createdAt) }}</small><p>{{ event.note }}</p><p v-if="event.kind === 'EXTEND'">{{ fullDate(event.previousDueOn) }} → {{ fullDate(event.dueOn) }}</p><div v-if="event.photos.length" class="shared-proof-photos"><img v-for="photo in event.photos" :key="photo.id" :src="photo.url" :alt="handoverKind[event.kind] + '照片'" loading="lazy" /></div></div></li></ol>
        </article>
        <p v-if="detail.loans.length >= 50" class="shared-limit-note">展示最近 50 次申请与最近 100 条交接记录，进行中的借用优先显示。</p>
      </template>
    </template>
    <template v-else>
      <div v-if="items.length" class="shared-grid"><button v-for="item in items" :key="item.id" type="button" class="shared-card" @click="open(item.id)"><div class="shared-card-image"><img v-if="item.photos[0]" :src="item.photos[0].url" :alt="item.name" loading="lazy" /><Package v-else :size="46" :stroke-width="1" aria-hidden="true" /><span class="shared-status" :data-status="item.status">{{ itemStatus[item.status] }}</span></div><div class="shared-card-body"><h3>{{ item.name }}</h3><p>{{ item.description || '等一次朋友间的好好使用。' }}</p><small>保管人 · {{ item.custodian.displayName }}</small></div></button></div>
      <div v-else-if="!loading && !error" class="shared-empty"><Package :size="42" :stroke-width="1" aria-hidden="true" /><h3>{{ search || filter !== 'all' ? '暂时没有符合条件的物品' : '一个朋友间的物品架' }}</h3><p>{{ search || filter !== 'all' ? '换个筛选，或试试其他名称。' : '相机、读完的书、露营装备，都可以从这里开始流转。' }}</p><button v-if="!archived && filter === 'all' && !search" type="button" class="button" @click="start('create')">登记第一件物品</button></div>
      <p :aria-busy="loading" v-if="loading" class="loading" role="status"><LoaderCircle class="spinner" :size="18" />正在整理物品架…</p>
      <button v-if="cursor" type="button" class="button shared-more" :disabled="loading" @click="load(true)">查看更多物品</button>
    </template>
    <BaseModal :open="!!editor" :title="editorTitle" :busy="busy" @close="closeEditor">
      <form :aria-busy="busy" class="shared-form" @submit.prevent="submit">
        <template v-if="editor === 'create' || editor === 'edit'">
          <label class="field">物品名称<input v-model="name" maxlength="80" required :disabled="busy" placeholder="例如：富士相机、双人帐篷" /></label>
          <label class="field">物品说明<textarea v-model="description" maxlength="2000" rows="3" :disabled="busy" placeholder="使用方式、配件清单、需要留意的地方…"></textarea></label>
          <label class="field">保管人<select v-model="custodianId" required :disabled="busy || membersLoading"><option :value="undefined" disabled>选择当前圈友</option><option v-for="member in members" :key="member.user.id" :value="member.user.id">{{ member.user.displayName }}</option></select><small>由谁保管，就由谁与朋友交接；物主始终是登记人。</small></label>
          <label v-if="editor === 'edit'" class="shared-checkbox"><input v-model="replacePhotos" type="checkbox" :disabled="busy" />替换现有照片（不选新照片则清空）</label>
        </template>
        <template v-if="editor === 'apply'"><p class="shared-form-hint">物主同意后，还需要在见面时登记借出交接。</p><div class="shared-date-pair"><label class="field">借用日期<input v-model="startsOn" type="date" :min="itemToday()" required :disabled="busy" /></label><label class="field">预计归还日期<input v-model="dueOn" type="date" :min="startsOn || itemToday()" required :disabled="busy" /></label></div><label class="field">借用说明（可选）<textarea v-model="note" rows="3" maxlength="1000" :disabled="busy" placeholder="想用来做什么、怎样安排交接…"></textarea></label></template>
        <template v-if="editor === 'extend'"><p class="shared-form-hint">原定归还：{{ fullDate(loan?.dueOn) }}。延期后会按新日期提醒。</p><label class="field">新的归还日期<input v-model="dueOn" type="date" :min="loan?.dueOn" required :disabled="busy" /></label></template>
        <label v-if="editor === 'OUT' || editor === 'RETURN' || editor === 'extend'" class="field">{{ editor === 'extend' ? '延期说明' : '交接说明' }}<textarea v-model="note" rows="3" maxlength="1000" required :disabled="busy" :placeholder="editor === 'RETURN' ? '确认收到的物品、配件与状态…' : editor === 'OUT' ? '交接地点、物品状态与随附配件…' : '和朋友约好的新安排…'"></textarea></label>
        <div v-if="editor === 'create' || editor === 'edit' || editor === 'OUT' || editor === 'RETURN'" class="shared-upload"><label class="field"><span class="flex items-center gap-2"><Camera :size="16" />{{ editor === 'create' || editor === 'edit' ? '物品照片（可选）' : '交接照片（可选）' }}</span><input type="file" accept="image/jpeg,image/png" multiple :disabled="busy" @change="chooseFiles" /><small>最多三张 JPG / PNG，合计不超过 8 MB。</small></label><div v-if="previews.length" class="shared-proof-photos"><img v-for="(url, index) in previews" :key="url" :src="url" :alt="'待上传照片 ' + (index + 1)" /></div></div>
        <p v-if="formError" role="alert" class="shared-error">{{ formError }}</p>
        <p v-if="stale" class="shared-form-hint">内容已更新，请关闭窗口后刷新详情再操作。</p>
        <footer class="shared-form-footer"><button type="button" class="button" :disabled="busy" @click="closeEditor">取消</button><button type="submit" class="button button-primary" :disabled="busy || stale || membersLoading || !writable"><LoaderCircle v-if="busy" :size="15" class="spinner" />{{ editor === 'apply' ? '提交借用申请' : editor === 'OUT' ? '确认借出' : editor === 'RETURN' ? '确认收到并归还' : editor === 'extend' ? '保存延期' : '保存物品' }}</button></footer>
      </form>
    </BaseModal>
  </section>
</template>
