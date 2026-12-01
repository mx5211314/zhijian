<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { ArrowDown, ArrowUp, LoaderCircle, Plus, Search, X } from '@lucide/vue'
import { errorMessage } from '../lib/api'
import { circleWelcome, welcomeAccessLost, welcomeConflict, type WelcomeFeature, type WelcomeInput, type WelcomePage } from '../lib/circle-welcome'
import { useConfirmationStore } from '../stores/confirmation'
import { useSaveState } from '../composables/use-save-state'
import SaveFeedback from './SaveFeedback.vue'
const props = defineProps<{ page: WelcomePage }>()
const emit = defineEmits<{ saved: [page: WelcomePage]; close: []; unavailable: []; reload: [] }>()
const confirmation = useConfirmationStore()
const form = ref<WelcomeInput>({ title: '', introduction: '', relationships: '', conventions: '', featured: [], revision: 0 })
const selected = ref<WelcomeFeature[]>([])
const search = ref(''), candidates = ref<WelcomeFeature[]>([]), cursor = ref<number | null>(null)
const busy = ref(false), searching = ref(false), error = ref(''), searchError = ref(''), conflicted = ref(false)
let generation = 0, searchVersion = 0
watch(() => props.page.circleId, () => {
  generation++; searchVersion++
  form.value = { title: props.page.title, introduction: props.page.introduction, relationships: props.page.relationships, conventions: props.page.conventions, featured: [], revision: props.page.revision }
  selected.value = props.page.featured.map(row => ({ ...row }))
  candidates.value = []; search.value = ''; cursor.value = null
  busy.value = searching.value = conflicted.value = false; error.value = searchError.value = ''
}, { immediate: true })
onBeforeUnmount(() => { generation++; searchVersion++ })
async function find(more = false) {
  if (busy.value) return
  const version = ++searchVersion, target = props.page.circleId, term = search.value.trim()
  searching.value = true; searchError.value = ''
  if (!more) { candidates.value = []; cursor.value = null }
  try {
    const result = await circleWelcome.candidates(target, term, more ? cursor.value ?? undefined : undefined)
    if (version !== searchVersion) return
    candidates.value = more ? [...candidates.value, ...result.items] : result.items
    cursor.value = result.nextCursor ?? null
  } catch (cause) {
    if (version !== searchVersion) return
    searchError.value = errorMessage(cause)
    if (welcomeAccessLost(cause)) emit('unavailable')
  } finally { if (version === searchVersion) searching.value = false }
}
watch(search, () => { searchVersion++; searching.value = false; candidates.value = []; cursor.value = null })
function add(row: WelcomeFeature) {
  if (!busy.value && selected.value.length < 8 && !selected.value.some(item => item.postId === row.postId)) selected.value.push({ ...row, note: '' })
}
function move(index: number, direction: number) {
  if (busy.value || index + direction < 0 || index + direction >= selected.value.length) return
  const copy = [...selected.value], row = copy.splice(index, 1)[0]!
  copy.splice(index + direction, 0, row); selected.value = copy
}
async function save() {
  if (busy.value || conflicted.value) return
  if (!form.value.title.trim()) { error.value = '请填写欢迎标题'; return }
  const version = generation, target = props.page.circleId
  if (!saveState.start()) return
  busy.value = true; error.value = ''
  try {
    const page = await circleWelcome.save(target, { ...form.value, featured: selected.value.map(({ postId, note }) => ({ postId, note })) })
    if (version === generation) { saveState.succeed(); emit('saved', page) }
  } catch (cause) {
    if (version !== generation) return
    saveState.fail(cause)
    error.value = errorMessage(cause); conflicted.value = welcomeConflict(cause)
    if (welcomeAccessLost(cause)) emit('unavailable')
  } finally { if (version === generation) busy.value = false }
}
async function reload() {
  if (await confirmation.ask({ title: '载入最新欢迎资料？', message: '本次未保存的修改会清空。可以先复制需要保留的文字。', confirmLabel: '载入最新内容' })) emit('reload')
}
async function close() {
  if (await saveState.confirmClose()) emit('close')
}
const saveState = useSaveState({ snapshot: () => JSON.stringify([form.value, selected.value]),
  identity: () => props.page.circleId, busy, canRetry: () => !conflicted.value, retry: save })
</script>
<template>
  <section class="welcome-editor paper-panel" aria-label="编辑新人欢迎页">
    <div class="welcome-section-head"><h2>编辑新人欢迎页</h2><button class="text-link" :disabled="busy" @click="close">取消编辑</button></div>
    <form :aria-busy="busy" @submit.prevent="save">
      <fieldset :disabled="busy" class="welcome-fields">
        <label class="field"><span class="field-label">欢迎标题</span><input v-model="form.title" class="input" maxlength="80" required /></label>
        <label class="field"><span class="field-label">欢迎介绍 · 圈子的来历</span><textarea v-model="form.introduction" class="input" rows="5" maxlength="3000" placeholder="为什么有了这个圈子？有什么想对新朋友说的话？" /></label>
        <label class="field"><span class="field-label">大家之间的关系</span><textarea v-model="form.relationships" class="input" rows="3" maxlength="1500" placeholder="我们是怎么认识的，有哪些共同的故事？" /></label>
        <label class="field"><span class="field-label">圈内约定</span><textarea v-model="form.conventions" class="input" rows="5" maxlength="3000" placeholder="适合分享什么？合照和转发需要怎样征求同意？" /></label>
        <div class="welcome-section-head"><h3>精选记录</h3><span class="field-hint">{{ selected.length }} / 8</span></div>
        <p class="field-hint">只选择本圈记录。按下方顺序展示，推荐理由可以留空。</p>
        <ol class="welcome-selected">
          <li v-for="(row, index) in selected" :key="row.postId">
            <div class="welcome-section-head"><strong>{{ index + 1 }}. {{ row.title }}</strong><div class="welcome-row-actions">
              <button type="button" class="icon-button" :aria-label="'上移精选 ' + row.title" :disabled="index === 0" @click="move(index, -1)"><ArrowUp :size="15" /></button>
              <button type="button" class="icon-button" :aria-label="'下移精选 ' + row.title" :disabled="index === selected.length - 1" @click="move(index, 1)"><ArrowDown :size="15" /></button>
              <button type="button" class="icon-button" :aria-label="'移除精选 ' + row.title" @click="selected.splice(index, 1)"><X :size="15" /></button>
            </div></div>
            <p v-if="!row.available" class="field-hint">此记录已失效或你无权查看，可以移除。</p>
            <label class="field mt-2"><span class="field-label">推荐理由 {{ index + 1 }}（选填）</span><input v-model="row.note" class="input" maxlength="200" /></label>
          </li>
        </ol>
        <div class="welcome-search-row"><label class="field"><span class="field-label">查找本圈记录</span><input v-model="search" type="search" class="input" maxlength="100" placeholder="按标题或正文查找" @keydown.enter.prevent="find()" /></label><button type="button" class="button" :disabled="searching" @click="find()"><Search :size="15" />{{ searching ? '查找中…' : '查找记录' }}</button></div>
        <p v-if="searchError" role="alert" class="error-text">{{ searchError }}</p>
        <ul class="welcome-candidates"><li v-for="row in candidates" :key="row.postId"><div><strong>{{ row.title }}</strong><p>{{ row.excerpt }}</p></div><button type="button" class="button button-small" :disabled="selected.length >= 8 || selected.some(item => item.postId === row.postId)" :aria-label="'选入精选 ' + row.title" @click="add(row)"><Plus :size="14" />{{ selected.some(item => item.postId === row.postId) ? '已选' : '选入' }}</button></li></ul>
        <button v-if="cursor" type="button" class="text-link" :disabled="searching" @click="find(true)">更多候选记录</button>
      </fieldset>
      <SaveFeedback :state="saveState" />
      <p v-if="error" class="error-text mt-4" role="alert">{{ error }}</p>
      <div class="welcome-form-actions"><button v-if="conflicted" type="button" class="button" @click="reload">载入最新内容</button><button class="button button-primary" type="submit" :disabled="busy || conflicted"><LoaderCircle v-if="busy" :size="15" class="spinner" />{{ saveState.label('保存欢迎页') }}</button></div>
    </form>
  </section>
</template>
