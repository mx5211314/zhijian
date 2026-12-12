<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft, BookOpen, Check, LockKeyhole, Plus, Send, Users } from '@lucide/vue'
import BaseModal from '../components/BaseModal.vue'
import PageHeader from '../components/PageHeader.vue'
import { api, errorMessage } from '../lib/api'
import { commonHabits, habitDateText, habitEntryDate, habitKindText, habitStatusText, type CommonHabit, type HabitDetail, type HabitEntry, type HabitVisibility, type TravelInput } from '../lib/common-habits'
import { useConfirmationStore } from '../stores/confirmation'
import { allowEditorNavigation, registerUnsavedEditor } from '../lib/unsaved-changes'
import type { Circle } from '../types'
import '../styles/common-habits.css'

const route = useRoute(), router = useRouter(), confirmation = useConfirmationStore()
const circleId = computed(() => Number(route.params.id))
const selectedId = computed(() => Number(route.query.habit) || undefined)
const circle = ref<Circle>(), habits = ref<CommonHabit[]>([]), detail = ref<HabitDetail>()
const loading = ref(false), selecting = ref(false), busy = ref(false), moreBusy = ref(false)
const error = ref(''), notice = ref(''), today = ref(''), cursor = ref<number | null>(null)
const content = ref(''), visibility = ref<HabitVisibility>('SELF'), entryDate = ref('')
const baseline = ref(''), travelOpen = ref(false), editOpen = ref(false), modalError = ref('')
const travel = ref<TravelInput>({ title: '', prompt: '今天的旅途中，最想留住哪个瞬间？', startDate: '', endDate: '', visibility: 'SELF' })
const editTitle = ref(''), editPrompt = ref('')
let loadSerial = 0, detailSerial = 0
const habit = computed(() => detail.value?.habit)
const archived = computed(() => circle.value?.status === 'ARCHIVED')
const myEntry = computed(() => detail.value?.myEntries.find(e => e.entryDate === entryDate.value))
const activeHabits = computed(() => habits.value.filter(h => h.status !== 'ENDED'))
const endedHabits = computed(() => habits.value.filter(h => h.status === 'ENDED'))
const draftKey = () => JSON.stringify([content.value, visibility.value])
const dirty = computed(() => !!detail.value && draftKey() !== baseline.value)
const disposers = [
  registerUnsavedEditor({ active: () => !!detail.value && !travelOpen.value && !editOpen.value, dirty: () => dirty.value, busy: () => busy.value, snapshot: draftKey }),
  registerUnsavedEditor({ active: () => travelOpen.value, dirty: () => !!travel.value.title.trim(), busy: () => busy.value, snapshot: () => JSON.stringify(travel.value) }),
  registerUnsavedEditor({ active: () => editOpen.value, dirty: () => editTitle.value !== habit.value?.title || editPrompt.value !== habit.value?.prompt, busy: () => busy.value, snapshot: () => JSON.stringify([editTitle.value, editPrompt.value]) }),
]
const canLeave = () => allowEditorNavigation(confirmation.ask)
function warnBeforeUnload(event: BeforeUnloadEvent) {
  if (dirty.value || busy.value || (travelOpen.value && !!travel.value.title.trim()) || (editOpen.value && (editTitle.value !== habit.value?.title || editPrompt.value !== habit.value?.prompt))) { event.preventDefault(); event.returnValue = '' }
}
window.addEventListener('beforeunload', warnBeforeUnload)
onBeforeUnmount(() => { loadSerial++; detailSerial++; disposers.forEach(dispose => dispose()); window.removeEventListener('beforeunload', warnBeforeUnload) })

function resetEditor() {
  content.value = myEntry.value?.content ?? ''
  visibility.value = myEntry.value?.visibility ?? 'SELF'
  baseline.value = draftKey()
}
function apply(next: HabitDetail, more = false) {
  detail.value = more && detail.value ? { ...next, entries: [...detail.value.entries, ...next.entries] } : next
  today.value = next.today
  if (!more) {
    if (!entryDate.value || entryDate.value < next.habit.startDate || entryDate.value > next.habit.endDate || next.habit.kind === 'WEEKLY')
      entryDate.value = habitEntryDate(next.habit, next.today)
    resetEditor()
    habits.value = [next.habit, ...habits.value.filter(h => h.id !== next.habit.id)].sort((a, b) => b.id - a.id)
  }
}
async function loadDetail(id: number) {
  const request = ++detailSerial, scope = circleId.value
  selecting.value = true; error.value = ''; detail.value = undefined
  try {
    const next = await commonHabits.detail(scope, id)
    if (request !== detailSerial || scope !== circleId.value) return
    entryDate.value = habitEntryDate(next.habit, next.today); apply(next)
  } catch (cause) { if (request === detailSerial) error.value = errorMessage(cause) }
  finally { if (request === detailSerial) selecting.value = false }
}
async function load() {
  const request = ++loadSerial, scope = circleId.value
  detailSerial++; loading.value = true; selecting.value = false; error.value = ''; detail.value = undefined; habits.value = []
  try {
    const [info, page] = await Promise.all([api.circle(scope), commonHabits.current(scope)])
    if (request !== loadSerial) return
    circle.value = info; habits.value = page.items; cursor.value = page.nextCursor; today.value = page.today
    const id = selectedId.value ?? page.items.find(h => h.kind === 'DAILY' && h.status === 'ACTIVE')?.id ?? page.items[0]?.id
    if (id) await loadDetail(id)
  } catch (cause) { if (request === loadSerial) error.value = errorMessage(cause) }
  finally { if (request === loadSerial) loading.value = false }
}
async function select(h: CommonHabit) {
  if (h.id === habit.value?.id || busy.value) return
  await router.replace({ query: { ...route.query, habit: String(h.id) } })
}
async function moreHabits() {
  if (!cursor.value || moreBusy.value) return
  moreBusy.value = true; error.value = ''
  const scope = circleId.value
  try {
    const page = await commonHabits.list(scope, cursor.value)
    if (scope !== circleId.value) return
    const known = new Set(habits.value.map(h => h.id))
    habits.value.push(...page.items.filter(h => !known.has(h.id))); cursor.value = page.nextCursor
  } catch (cause) { error.value = errorMessage(cause) } finally { moreBusy.value = false }
}
async function moreEntries() {
  if (!habit.value || !detail.value?.nextCursor || busy.value) return
  await act(() => commonHabits.detail(circleId.value, habit.value!.id, detail.value!.nextCursor!), '', true)
}
async function act(work: () => Promise<HabitDetail>, message: string, more = false) {
  if (busy.value) return
  const scope = circleId.value, id = habit.value?.id
  busy.value = true; error.value = ''; notice.value = ''
  try {
    const next = await work()
    if (scope !== circleId.value || (id !== habit.value?.id && !travelOpen.value)) return
    apply(next, more); notice.value = message
    return next
  } catch (cause) { error.value = errorMessage(cause) }
  finally { busy.value = false }
}
async function save(skipped = false, privateOnly = false) {
  if (!habit.value) return
  if (skipped && dirty.value && !await confirmation.ask({ title: '跳过这一次？', message: '尚未保存的文字会被清空，跳过只对自己可见。', confirmLabel: '这次跳过' })) return
  await act(() => commonHabits.save(circleId.value, habit.value!.id, entryDate.value, {
    revision: myEntry.value?.revision ?? 0, content: skipped ? '' : privateOnly ? myEntry.value!.content : content.value,
    visibility: skipped || privateOnly || habit.value!.visibility === 'SELF' ? 'SELF' : visibility.value, skipped,
  }), skipped ? '这次先歇一歇，只有你知道。' : privateOnly ? '已收为私密，圈内回顾也已更新。' : '这句话已收好。')
}
async function remove(entry: HabitEntry) {
  if (!habit.value || !await confirmation.ask({ title: '收回这条记录？', message: '这句话也会从共同回顾中移除。', confirmLabel: '收回记录', tone: 'danger' })) return
  await act(() => commonHabits.remove(circleId.value, habit.value!.id, entry), '已收回这条记录。')
}
async function finish() {
  if (!habit.value || !await canLeave() || !await confirmation.ask({ title: '结束并收好这一段？', message: '现有文字会自动整理为回顾，结束后仍可收为私密或删除。', confirmLabel: '结束并整理' })) return
  await act(() => commonHabits.finish(circleId.value, habit.value!), '这一段已整理为回顾。')
}
async function changeDate(event: Event) {
  const input = event.target as HTMLInputElement, next = input.value, previous = entryDate.value
  if (!await canLeave()) { input.value = previous; return }
  entryDate.value = next; resetEditor()
}
async function openTravel() {
  if (!await canLeave()) return
  resetEditor()
  travel.value = { title: '', prompt: '今天的旅途中，最想留住哪个瞬间？', startDate: today.value, endDate: today.value, visibility: 'SELF' }
  modalError.value = ''; travelOpen.value = true
}
async function createTravel() {
  if (busy.value) return
  busy.value = true; modalError.value = ''
  try {
    const next = await commonHabits.create(circleId.value, travel.value)
    travelOpen.value = false; entryDate.value = habitEntryDate(next.habit, next.today); apply(next)
    busy.value = false
    await router.replace({ query: { ...route.query, habit: String(next.habit.id) } }); notice.value = '旅行记录已准备好。'
  } catch (cause) { modalError.value = errorMessage(cause) } finally { busy.value = false }
}
async function openEdit() {
  if (!habit.value || !await canLeave()) return
  resetEditor()
  editTitle.value = habit.value.title; editPrompt.value = habit.value.prompt; modalError.value = ''; editOpen.value = true
}
async function editHabit() {
  if (busy.value || !habit.value) return
  busy.value = true; modalError.value = ''
  try { apply(await commonHabits.edit(circleId.value, habit.value, editTitle.value, editPrompt.value)); editOpen.value = false }
  catch (cause) { modalError.value = errorMessage(cause) } finally { busy.value = false }
}
async function closeModal() { if (!busy.value && await canLeave()) { travelOpen.value = false; editOpen.value = false } }
watch(circleId, load, { immediate: true })
watch(selectedId, id => { if (id && id !== habit.value?.id && !loading.value) void loadDetail(id) })
</script>

<template>
  <section class="habits-page" aria-label="共同习惯与轻量签到">
    <RouterLink :to="'/circles/' + circleId" class="habits-back"><ArrowLeft :size="16" />返回{{ circle?.name ?? '圈子' }}</RouterLink>
    <PageHeader class="habits-header" eyebrow="留一点日常给彼此" title="共同习惯" description="一周一个问题，一天一句话。想来就来，也可以歇一歇。">
      <template #actions>
      <button class="button primary" type="button" :disabled="loading || busy || archived || !today" @click="openTravel"><Plus :size="17" />发起旅行记录</button>
      </template>
    </PageHeader>
    <p v-if="archived" class="habits-note">圈子已归档，可以翻阅和收回已有记录。</p>
    <div v-if="error" class="habits-error" role="alert"><p>{{ error }}</p><button class="button secondary" type="button" :disabled="loading || busy" @click="load">重新加载</button></div>
    <p v-if="notice" class="habits-notice" role="status">{{ notice }}</p>
    <p v-if="loading" class="habits-note" role="status">正在准备这一段日常…</p>
    <div v-else class="habits-layout">
      <aside class="habits-sidebar" aria-label="选择共同习惯">
        <h2>一起慢慢来</h2>
        <button v-for="item in activeHabits" :key="item.id" class="habit-pick" :class="{ selected: item.id === habit?.id }" :aria-pressed="item.id === habit?.id" :disabled="busy || selecting" type="button" @click="select(item)">
          <span class="habit-pick-kind">{{ habitKindText[item.kind] }}<LockKeyhole v-if="item.visibility === 'SELF'" :size="13" aria-label="仅自己可见" /></span>
          <strong>{{ item.title }}</strong><span>{{ habitDateText(item.startDate) }} — {{ habitDateText(item.endDate) }} · {{ habitStatusText[item.status] }}</span>
        </button>
        <template v-if="endedHabits.length"><h2 class="habits-history-title"><BookOpen :size="15" />已经收好的日子</h2>
          <button v-for="item in endedHabits" :key="item.id" class="habit-pick habit-pick-ended" :class="{ selected: item.id === habit?.id }" :aria-pressed="item.id === habit?.id" :disabled="busy || selecting" type="button" @click="select(item)"><span class="habit-pick-kind">{{ habitKindText[item.kind] }} · {{ item.visibility === 'SELF' ? '仅自己' : '圈内' }}</span><strong>{{ item.title }}</strong><span>{{ item.startDate }} — {{ item.endDate }}</span></button>
        </template>
        <button v-if="cursor" class="button secondary" type="button" :disabled="moreBusy" @click="moreHabits">{{ moreBusy ? '正在翻阅…' : '更早的日子' }}</button>
        <p class="habits-soft-note">这里没有连续天数、缺席名单和排名。每一次出现，都刚刚好。</p>
      </aside>
      <div class="habit-main">
        <p v-if="selecting" class="habits-note" role="status">正在打开…</p>
        <template v-else-if="habit && detail">
          <article class="habit-prompt"><div class="habit-meta"><span>{{ habitKindText[habit.kind] }}</span><span>{{ habitStatusText[habit.status] }}</span><span><component :is="habit.visibility === 'SELF' ? LockKeyhole : Users" :size="13" />{{ habit.visibility === 'SELF' ? '仅自己可见' : '仅圈内可见' }}</span></div><h2>{{ habit.title }}</h2><p class="habit-question">{{ habit.prompt }}</p><div class="habit-prompt-footer"><span>{{ habit.startDate }} — {{ habit.endDate }} · 北京时间</span><button v-if="habit.canManage && habit.status !== 'ENDED'" type="button" class="habit-text-button" :disabled="busy" @click="openEdit">修改问题</button></div></article>
          <section v-if="habit.status === 'ENDED'" class="habit-recap" aria-label="自动整理的回顾"><span class="habits-eyebrow"><BookOpen :size="16" />这一段，已收好</span><template v-if="detail.sharedRecap !== null"><h3>我们的共同回顾</h3><p>{{ detail.sharedRecap }}</p></template><h3>只给自己的回顾</h3><p>{{ detail.personalRecap }}</p><small>回顾只用原句整理；收回的文字会同步移除。</small></section>
          <form class="habit-editor" @submit.prevent="save()">
            <div class="habit-editor-title"><h3>{{ habit.kind === 'WEEKLY' ? '留一个回答' : '留住这一天' }}</h3><span v-if="myEntry?.skipped" class="habit-skip-state">这次歇一歇 · 仅自己知道</span><span v-else-if="myEntry" class="habit-saved"><Check :size="14" />已收好</span></div>
            <label v-if="habit.kind === 'TRAVEL'" class="habit-date-field">记录日期<input type="date" :value="entryDate" :min="habit.startDate" :max="today < habit.endDate ? today : habit.endDate" :disabled="busy || habit.status === 'UPCOMING'" @change="changeDate" /></label>
            <label class="habit-content-label" for="habit-content">{{ habit.kind === 'WEEKLY' ? '我的回答' : '我的一句话' }}</label>
            <textarea id="habit-content" v-model="content" maxlength="500" rows="3" placeholder="一点小事，一点心情，都可以。" :disabled="busy || !habit.canWrite" aria-describedby="habit-content-hint" />
            <div id="habit-content-hint" class="habit-content-hint"><span>不必写得完整，一句话也很好。</span><span>{{ content.length }}/500</span></div>
            <fieldset class="habit-visibility" :disabled="busy || !habit.canWrite || habit.visibility === 'SELF'"><legend>这句话给谁看</legend><label><input v-model="visibility" type="radio" value="SELF" /><LockKeyhole :size="14" />仅自己可见</label><label v-if="habit.visibility === 'CIRCLE'"><input v-model="visibility" type="radio" value="CIRCLE" /><Users :size="14" />仅圈内可见</label></fieldset>
            <p class="habit-privacy-hint">{{ visibility === 'CIRCLE' ? '圈友可以看到，结束后也会进入共同回顾。' : '这句话只留给你，不会进入共同回顾。' }}</p>
            <div class="habit-actions"><button type="submit" class="button primary" :disabled="busy || !habit.canWrite || !content.trim()"><Send :size="15" />{{ busy ? '正在收好…' : myEntry && !myEntry.skipped ? '保存修改' : '收好这句话' }}</button><button type="button" class="button secondary" :disabled="busy || !habit.canWrite || !!myEntry?.skipped" @click="save(true)">{{ habit.kind === 'WEEKLY' ? '本周跳过' : '今天跳过' }}</button><button v-if="myEntry?.visibility === 'CIRCLE' && !myEntry.skipped" type="button" class="habit-text-button" :disabled="busy" @click="save(false, true)">收为私密</button><button v-if="myEntry" type="button" class="habit-text-button" :disabled="busy" @click="remove(myEntry)">收回记录</button></div>
            <p v-if="!habit.canWrite" class="habits-soft-note">{{ habit.status === 'UPCOMING' ? '旅行还未开始，到了那天再来记一句吧。' : '文字已收好，仍可收为私密或收回记录。' }}</p>
          </form>
          <section v-if="habit.visibility === 'CIRCLE'" class="habit-shared" aria-label="圈友留下的片刻"><h3>圈友留下的片刻</h3><p v-if="!detail.entries.length" class="habits-soft-note">还没有分享的文字。等想说的时候，再留一句。</p><article v-for="entry in detail.entries" :key="entry.id" class="habit-shared-entry"><div><strong>{{ entry.authorName }}{{ entry.mine ? ' · 我' : '' }}</strong><time :datetime="entry.entryDate">{{ habitDateText(entry.entryDate) }}</time></div><p>{{ entry.content }}</p></article><button v-if="detail.nextCursor" type="button" class="button secondary" :disabled="busy" @click="moreEntries">更多片刻</button></section>
          <details v-if="detail.myEntries.length > 1" class="habit-own-history"><summary>翻阅我在这段旅行的记录</summary><article v-for="entry in detail.myEntries" :key="entry.id"><span>{{ habitDateText(entry.entryDate) }} · {{ entry.skipped ? '这天歇一歇' : entry.visibility === 'SELF' ? '仅自己' : '圈内' }}</span><p v-if="!entry.skipped">{{ entry.content }}</p></article></details>
          <button v-if="habit.canManage && habit.status === 'ACTIVE'" class="habit-text-button habit-finish" type="button" :disabled="busy" @click="finish">结束并整理回顾</button>
        </template>
        <p v-else-if="!error" class="habits-note">这里还没有共同习惯。</p>
      </div>
    </div>
    <BaseModal :open="travelOpen" title="一起留住旅途的每一天" :busy="busy" @close="closeModal"><form class="habit-modal-form" @submit.prevent="createTravel"><p>每天留一个片刻，旅程结束后自动连成回顾。</p><label>旅行名称<input v-model="travel.title" maxlength="100" required placeholder="例如：海边慢慢走" :disabled="busy" /></label><label>每天想问的问题<textarea v-model="travel.prompt" maxlength="500" rows="2" required :disabled="busy" /></label><div class="habit-date-pair"><label>开始日期<input v-model="travel.startDate" type="date" required :disabled="busy" /></label><label>结束日期<input v-model="travel.endDate" type="date" :min="travel.startDate > today ? travel.startDate : today" required :disabled="busy" /></label></div><fieldset class="habit-visibility" :disabled="busy"><legend>旅行记录范围</legend><label><input v-model="travel.visibility" type="radio" value="SELF" />仅自己可见</label><label><input v-model="travel.visibility" type="radio" value="CIRCLE" />仅圈内可见</label></fieldset><p>{{ travel.visibility === 'SELF' ? '旅行标题、文字和回顾都只有你可以看到。' : '圈友可以参与，每句话仍可单独选择仅自己可见。' }}</p><p v-if="modalError" class="habits-error" role="alert">{{ modalError }}</p><button class="button primary" type="submit" :disabled="busy || !travel.title.trim() || !travel.prompt.trim()">{{ busy ? '正在准备…' : '准备这段旅程' }}</button></form></BaseModal>
    <BaseModal :open="editOpen" title="修改共同问题" :busy="busy" @close="closeModal"><form class="habit-modal-form" @submit.prevent="editHabit"><label>标题<input v-model="editTitle" maxlength="100" required :disabled="busy" /></label><label>共同问题<textarea v-model="editPrompt" maxlength="500" rows="3" required :disabled="busy" /></label><p v-if="modalError" class="habits-error" role="alert">{{ modalError }}</p><button class="button primary" type="submit" :disabled="busy">保存问题</button></form></BaseModal>
  </section>
</template>
