<script setup lang="ts">
import AppSelect from './AppSelect.vue'
import { nextTick, ref, watch } from 'vue'
import BaseModal from './BaseModal.vue'
import SaveFeedback from './SaveFeedback.vue'
import { useSaveState } from '../composables/use-save-state'
import { api, errorMessage } from '../lib/api'
import { relationshipsApi, type RelationshipEntry, type RelationshipEntryInput, type RelationshipRecord } from '../lib/relationships-api'

const props = defineProps<{ open: boolean; archiveId: number; canShare: boolean; kind: 'EXPERIENCE' | 'PREFERENCE'; entry?: RelationshipEntry; record?: RelationshipRecord; records: RelationshipRecord[] }>()
const emit = defineEmits<{ close: []; saved: [entry: RelationshipEntry] }>()
const title = ref(''), body = ref(''), category = ref('食物'), date = ref(''), location = ref('')
const postId = ref<number | null>(null), visibility = ref<'PRIVATE' | 'FRIEND'>('PRIVATE'), error = ref('')
const searching = ref(false), searchError = ref(''), search = ref(''), found = ref<RelationshipRecord[]>([])
let serial = 0
const snapshot = () => JSON.stringify([title.value, body.value, category.value, date.value, location.value, postId.value, visibility.value])
const state = useSaveState({ active: () => props.open, identity: () => props.entry?.id, snapshot, retry: save })
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
watch(() => props.open, async open => {
  serial++
  if (!open) return
  title.value = props.entry?.title ?? props.record?.title ?? ''; body.value = props.entry?.body ?? ''
  category.value = props.entry?.category || (props.kind === 'PREFERENCE' ? '食物' : '')
  date.value = props.entry?.occurredOn ?? props.record?.occurredOn ?? ''; location.value = props.entry?.location ?? props.record?.location ?? ''
  postId.value = props.entry?.postId ?? props.record?.id ?? null; visibility.value = props.entry?.visibility ?? 'PRIVATE'
  found.value = [...props.records]; searching.value = false; search.value = ''; error.value = searchError.value = ''
  if (props.entry?.postId && !found.value.some(p => p.id === props.entry?.postId)) found.value.push({ id: props.entry.postId, title: props.entry.postTitle || '关联记录', excerpt: '', occurredOn: null, location: '', kind: 'MEMORY' })
  await nextTick(); state.reset()
})
async function findRecords() {
  const request = ++serial; searching.value = true; searchError.value = ''
  try {
      const page = await api.feed({ search: search.value.trim() })
    if (request === serial) {
      const selected = found.value.filter(p => p.id === postId.value)
        found.value = [...new Map([...selected, ...page.items.map(p => ({ id: p.id, title: p.title || '一段日常', excerpt: '', occurredOn: p.occurredOn ?? null, location: p.location, kind: p.kind }))].map(p => [p.id, p])).values()]
    }
  } catch (cause) { if (request === serial) searchError.value = errorMessage(cause) }
  finally { if (request === serial) searching.value = false }
}
async function close() { if (await state.confirmClose()) emit('close') }
async function save() {
  if (!title.value.trim() || !state.start()) return
  error.value = ''
  const input: RelationshipEntryInput = { kind: props.kind, category: props.kind === 'PREFERENCE' ? category.value.trim() : '',
    title: title.value.trim(), body: body.value.trim(), occurredOn: props.kind === 'EXPERIENCE' ? date.value || null : null,
    location: props.kind === 'EXPERIENCE' ? location.value.trim() : '', postId: props.kind === 'EXPERIENCE' ? postId.value : null,
    visibility: visibility.value, revision: props.entry?.revision ?? 0 }
  try {
    const saved = props.entry ? await relationshipsApi.editEntry(props.archiveId, props.entry.id, input) : await relationshipsApi.addEntry(props.archiveId, input)
    state.succeed(); emit('saved', saved); emit('close')
  } catch (cause) { error.value = errorMessage(cause); state.fail(cause) }
}
</script>

<template>
  <BaseModal :open="open" :title="(entry ? '编辑' : '添加') + (kind === 'EXPERIENCE' ? '共同经历' : '朋友偏好')" :busy="state.saving.value" @close="close">
    <form class="relationship-form" @submit.prevent="save">
      <fieldset :disabled="state.saving.value">
        <label v-if="kind === 'PREFERENCE'">偏好类别<input v-model="category" list="relationship-categories" maxlength="40" placeholder="食物、音乐、旅行……" /></label>
        <datalist id="relationship-categories"><option>食物</option><option>音乐</option><option>旅行</option><option>书影音</option><option>其他</option></datalist>
        <label>{{ kind === 'EXPERIENCE' ? '经历标题' : '偏好名称' }}<input v-model="title" required maxlength="120" :placeholder="kind === 'EXPERIENCE' ? '一起做过的某件小事' : '比如：少糖的桂花拿铁'" /></label>
        <label>想记住的细节<textarea v-model="body" rows="4" maxlength="3000" placeholder="留下一点只有你知道的细节" /></label>
        <template v-if="kind === 'EXPERIENCE'">
          <div class="relationship-form-row"><label>经历日期<input v-model="date" type="date" min="0001-01-01" :max="today" /></label><label>经历地点<input v-model="location" maxlength="200" /></label></div>
          <label>关联已有记录（可选）<AppSelect v-model="postId"><option :value="null">不关联记录</option><option v-for="record in found" :key="record.id" :value="record.id">{{ record.title }}</option></AppSelect></label>
          <div class="relationship-search-row"><label>查找有权查看的记录<input v-model="search" maxlength="100" placeholder="标题或正文关键词" @keydown.enter.prevent="findRecords" /></label><button type="button" class="button button-secondary" :disabled="searching" @click="findRecords">{{ searching ? '查找中…' : '查找记录' }}</button></div>
          <p v-if="searchError" role="alert">{{ searchError }}</p>
        </template>
        <label>这条内容可见范围<AppSelect v-model="visibility"><option value="PRIVATE">只自己可见</option><option value="FRIEND" :disabled="!canShare">也给这位朋友看</option></AppSelect></label>
        <p class="relationship-hint">{{ canShare ? '只分享这一条；其他私密内容仍只在你的档案里。' : '关联当前有共同圈子的朋友后，可以逐条选择分享。' }}</p>
      </fieldset>
      <p v-if="error" class="relationship-error" role="alert">{{ error }}</p>
      <SaveFeedback :state="state" />
      <div class="relationship-actions"><button type="button" class="button button-secondary" :disabled="state.saving.value" @click="close">取消</button><button class="button" :disabled="state.saving.value || !title.trim()">{{ state.saving.value ? '保存中…' : '保存这条内容' }}</button></div>
    </form>
  </BaseModal>
</template>
