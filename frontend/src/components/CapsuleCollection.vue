<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { ArrowUpRight, CalendarDays, Hourglass, LoaderCircle, LockKeyhole, Plus } from '@lucide/vue'
import { useRoute, useRouter } from 'vue-router'
import { capsules, capsuleAccessLost, capsuleDays, capsuleModes, type Capsule, type CapsuleFilter } from '../lib/capsules'
import { errorMessage } from '../lib/api'
import { fullDate } from '../lib/format'
import { useSpaceStore } from '../stores/space'
import CapsuleEditor from './CapsuleEditor.vue'
import CapsuleDetail from './CapsuleDetail.vue'
import '../styles/capsules.css'
const props = defineProps<{ circleId?: number; archived?: boolean }>()
const route = useRoute(), router = useRouter(), space = useSpaceStore()
const items = ref<Capsule[]>([]), filter = ref<CapsuleFilter>('ALL'), cursor = ref<number | null>(), loading = ref(false), error = ref(''), retryMore = ref(false), editor = ref(false)
const selectedId = ref<number>()
const filters: { value: CapsuleFilter; label: string }[] = [{ value: 'ALL', label: '全部胶囊' }, { value: 'SEALED', label: '等待开启' }, { value: 'OPENED', label: '已经开启' }]
let serial = 0, controller: AbortController | undefined
async function load(more = false) {
  controller?.abort(); controller = new AbortController(); const request = ++serial
  loading.value = true; error.value = ''; retryMore.value = more
  if (!more) { items.value = []; cursor.value = undefined }
  try {
    const result = await capsules.list({ circleId: props.circleId, filter: filter.value, cursor: more ? cursor.value ?? undefined : undefined }, controller.signal)
    if (request === serial) { items.value = more ? [...new Map([...items.value, ...result.items].map(item => [item.id, item])).values()] : result.items; cursor.value = result.nextCursor }
  } catch (cause) { if (request === serial && !controller.signal.aborted) { error.value = errorMessage(cause); if (capsuleAccessLost(cause)) { items.value = []; cursor.value = undefined; selectedId.value = undefined; retryMore.value = false } } }
  finally { if (request === serial) loading.value = false }
}
watch([() => props.circleId, filter], () => { editor.value = false; selectedId.value = undefined; void load() }, { immediate: true })
watch(() => route.query.capsule, value => { const id = Number(value); selectedId.value = Number.isSafeInteger(id) && id > 0 ? id : undefined }, { immediate: true })
onBeforeUnmount(() => { serial++; controller?.abort() })
async function open(item: Capsule) { selectedId.value = item.id; await router.replace({ query: { ...route.query, capsule: String(item.id) } }) }
async function close() { selectedId.value = undefined; const query = { ...route.query }; delete query.capsule; await router.replace({ query }) }
function update(item: Capsule) { items.value = items.value.map(row => row.id === item.id ? item : row) }
function unavailable(id: number) { items.value = items.value.filter(item => item.id !== id) }
async function saved(item: Capsule) { editor.value = false; space.message('胶囊已封存，约定那天见。'); await load(); await open(item) }
function closeEditor() { editor.value = false; void load() }
</script>
<template>
  <section class="capsule-collection" aria-label="时间胶囊">
    <div class="capsule-collection-toolbar"><div class="capsule-filters" role="group" aria-label="胶囊筛选"><button v-for="option in filters" :key="option.value" type="button" :aria-pressed="filter === option.value" :class="{ selected: filter === option.value }" @click="filter = option.value">{{ option.label }}</button></div><button v-if="!archived" type="button" class="button button-primary button-small" @click="editor = true"><Plus :size="15" />创建胶囊</button></div>
    <p v-if="archived" class="field-hint mb-4">圈子已归档，仍可以等待和打开原有胶囊。</p>
    <p v-if="error" class="error-text mb-4" role="alert">{{ error }} <button type="button" class="text-link" @click="load(retryMore)">重新加载</button></p>
    <p :aria-busy="loading" v-if="loading" class="loading" role="status"><LoaderCircle :size="18" class="spinner" />正在取回时间的信件…</p>
    <div class="capsule-grid"><button v-for="item in items" :key="item.id" type="button" class="capsule-card" :class="{ opened: item.opened }" @click="open(item)"><span class="capsule-card-top"><span class="capsule-card-icon"><ArrowUpRight v-if="item.opened" :size="21" /><LockKeyhole v-else :size="20" :stroke-width="1.4" /></span><span class="capsule-card-status">{{ item.opened ? '如约开启' : `还有 ${capsuleDays(item.opensOn)} 天` }}</span></span><span class="capsule-kind">{{ capsuleModes[item.mode] }}<span v-if="item.circleName"> · {{ item.circleName }}</span></span><strong class="capsule-card-title">{{ item.title }}</strong><span class="capsule-card-date"><CalendarDays :size="13" />{{ fullDate(item.opensOn) }}</span><span class="capsule-card-footer"><span>{{ item.creator.displayName }} · {{ item.sealedCount }} 份已封存</span><span v-if="item.canContribute" class="capsule-pending">等你放入</span><span v-else>{{ item.opened ? '打开看看 ↗' : '安静等待' }}</span></span></button></div>
    <div v-if="!loading && !error && !items.length" class="capsule-empty"><span><Hourglass :size="32" :stroke-width="1.2" /></span><h2>{{ filter === 'OPENED' ? '有些心意，值得等一等' : filter === 'SEALED' ? '暂时没有等待中的胶囊' : '把此刻，留给未来' }}</h2><p>{{ filter === 'ALL' ? '写一段话，放几张照片。留给未来的自己，或约好与朋友一起打开。' : '约定的日期一到，属于你的胶囊就会出现在这里。' }}</p><button v-if="!archived && filter === 'ALL'" type="button" class="button" @click="editor = true">封存第一份心意</button></div>
    <button v-if="cursor && !error" type="button" class="button capsule-load-more" :disabled="loading" @click="load(true)">{{ loading ? '正在取回…' : '看看更早的胶囊' }}</button>
    <CapsuleEditor v-if="editor" :circle-id="circleId" @close="closeEditor" @saved="saved" />
    <CapsuleDetail v-if="selectedId" :id="selectedId" @close="close" @update="update" @unavailable="unavailable" />
  </section>
</template>
