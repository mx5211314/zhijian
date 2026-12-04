<script setup lang="ts">
import AppSelect from './AppSelect.vue'
import { onBeforeUnmount, ref, watch } from 'vue'
import { BarChart3, LoaderCircle, Plus, Trash2 } from '@lucide/vue'
import type { CirclePoll, CreatePoll } from '../types'
import { interactions, interactionAccessLost } from '../lib/circle-interactions'
import { errorMessage } from '../lib/api'
import { randomUuid } from '../lib/crypto'
import { useSpaceStore } from '../stores/space'
import BaseModal from './BaseModal.vue'
import PollCard from './PollCard.vue'
const props = defineProps<{ circleId: number; archived?: boolean }>()
const space = useSpaceStore(), polls = ref<CirclePoll[]>([]), cursor = ref<number | null>(), loading = ref(false), error = ref('')
const retryMore = ref(false)
const editor = ref(false), busy = ref(false), formError = ref(''), question = ref(''), options = ref(['', '']), multiple = ref(false), allowChange = ref(true), visibility = ref<CreatePoll['resultsVisibility']>('AFTER_VOTE'), closesAt = ref('')
let request = 0, generation = 0, controller: AbortController | undefined, requestKey = ''
function newKey() { requestKey = randomUuid() }
watch([question, options, multiple, allowChange, visibility, closesAt], newKey, { deep: true })
async function load(more = false) {
  controller?.abort(); controller = new AbortController(); const serial = ++request
  loading.value = true; error.value = ''; retryMore.value = more
  if (!more) { polls.value = []; cursor.value = undefined }
  try {
    const data = await interactions.polls(props.circleId, more ? cursor.value ?? undefined : undefined, controller.signal)
    if (serial === request) { polls.value = more ? [...new Map([...polls.value, ...data.items].map(poll => [poll.id, poll])).values()] : data.items; cursor.value = data.nextCursor }
  } catch (cause) {
    if (serial === request && !controller.signal.aborted) {
      error.value = errorMessage(cause)
      if (interactionAccessLost(cause)) { polls.value = []; cursor.value = undefined; retryMore.value = false }
    }
  }
  finally { if (serial === request) loading.value = false }
}
watch(() => props.circleId, () => { generation++; busy.value = false; editor.value = false; void load() }, { immediate: true })
onBeforeUnmount(() => { request++; generation++; controller?.abort() })
function open() {
  question.value = ''; options.value = ['', '']; multiple.value = false; allowChange.value = true; visibility.value = 'AFTER_VOTE'; formError.value = ''
  const tomorrow = new Date(Date.now() + 86400000)
  closesAt.value = new Date(tomorrow.getTime() + 8 * 3600000).toISOString().slice(0, 16)
  newKey(); editor.value = true
}
function update(item: CirclePoll) { polls.value = polls.value.map(poll => poll.id === item.id ? item : poll) }
function unavailable(id: number) { polls.value = polls.value.filter(poll => poll.id !== id); error.value = '这项投票已不可见，请刷新圈子。' }
async function create() {
  if (busy.value || props.archived) return
  formError.value = ''
  const close = new Date(closesAt.value + ':00+08:00')
  if (!Number.isFinite(close.getTime()) || close.getTime() <= Date.now()) { formError.value = '截止时间必须晚于现在'; return }
  const labels = options.value.map(value => value.trim())
  if (!question.value.trim() || labels.some(value => !value) || new Set(labels).size !== labels.length) { formError.value = '请填写题目和至少两个不同选项'; return }
  busy.value = true
  const current = generation
  try {
    await interactions.createPoll(props.circleId, { question: question.value.trim(), options: labels, multiple: multiple.value, closesAt: close.toISOString(), allowChange: allowChange.value, resultsVisibility: visibility.value, requestKey })
    if (current !== generation) return
    editor.value = false; await load(); if (current === generation) space.message('圈内投票已发起')
  } catch (cause) { if (current === generation) formError.value = errorMessage(cause) }
  finally { if (current === generation) busy.value = false }
}
</script>
<template>
  <section aria-label="圈内投票" class="circle-polls">
    <div class="section-heading"><div><h2 class="text-sm font-medium flex gap-2 items-center"><BarChart3 :size="16" />听听大家的选择</h2><p class="field-hint mt-1">圈友共同决定下一件小事。</p></div><button v-if="!archived" type="button" class="button button-primary button-small" @click="open"><Plus :size="14" />发起投票</button></div>
    <p v-if="error" class="error-text mb-3" role="alert">{{ error }}<button class="text-link" type="button" @click="load(retryMore)">重新加载</button></p>
    <p :aria-busy="loading" v-if="loading" class="loading" role="status"><LoaderCircle class="spinner" :size="18" />正在查看投票…</p>
    <div class="space-y-4"><PollCard v-for="poll in polls" :key="poll.id" :poll="poll" @update="update" @unavailable="unavailable" /></div>
    <p v-if="!loading && !error && !polls.length" class="paper-panel poll-empty">还没有投票。下次去哪里，一起选一选。</p>
    <button v-if="cursor" type="button" class="button mt-4" :disabled="loading" @click="load(true)">查看更多投票</button>
  </section>
  <BaseModal :open="editor" title="发起圈内投票" :busy="busy" @close="editor = false">
    <form :aria-busy="busy" class="space-y-4" @submit.prevent="create"><fieldset :disabled="busy" class="space-y-4">
      <label class="field"><span class="field-label">投票题目</span><input v-model="question" class="input" maxlength="100" placeholder="比如：周末去哪里？" required /></label>
      <div class="space-y-2"><div v-for="(_, index) in options" :key="index" class="flex gap-2"><label class="field flex-1"><span class="sr-only">选项 {{ index + 1 }}</span><input v-model="options[index]" class="input" maxlength="100" :placeholder="'选项 ' + (index + 1)" required /></label><button v-if="options.length > 2" type="button" class="icon-button" :aria-label="'删除选项 ' + (index + 1)" @click="options.splice(index, 1)"><Trash2 :size="14" /></button></div><button v-if="options.length < 10" class="text-link" type="button" @click="options.push('')"><Plus :size="14" />添加选项（{{ options.length }}/10）</button></div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3"><label class="field"><span class="field-label">选择方式</span><AppSelect v-model="multiple" class="input"><option :value="false">单选</option><option :value="true">多选</option></AppSelect></label><label class="field"><span class="field-label">截止时间（北京时间）</span><input v-model="closesAt" class="input" type="datetime-local" required /></label></div>
      <label class="field"><span class="field-label">结果何时可见</span><AppSelect v-model="visibility" class="input"><option value="ALWAYS">始终可见</option><option value="AFTER_VOTE">投票后可见</option><option value="AFTER_CLOSE">截止后可见</option></AppSelect></label>
      <label class="flex items-center gap-2 text-sm"><input v-model="allowChange" type="checkbox" />允许圈友在截止前修改投票</label>
      <p class="field-hint">发布后题目、选项和规则固定，请确认后发起。</p>
      <p v-if="formError" class="error-text" role="alert">{{ formError }}</p><div class="flex justify-end gap-2"><button type="button" class="button" @click="editor = false">取消</button><button class="button button-primary" type="submit"><LoaderCircle v-if="busy" :size="14" class="spinner" />发起投票</button></div>
    </fieldset></form>
  </BaseModal>
</template>
