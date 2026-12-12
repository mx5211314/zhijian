<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft, BookHeart, CalendarDays, Heart, LockKeyhole, MapPin, Pencil, Plus, Search, Share2, Trash2, Users } from '@lucide/vue'
import { errorMessage } from '../lib/api'
import { relationshipsApi, type RelationshipArchive, type RelationshipEntry, type RelationshipMemoryList, type RelationshipRecord, type RelationshipSummary, type ReceivedRelationship, type ReceivedRelationshipSummary } from '../lib/relationships-api'
import { useConfirmationStore } from '../stores/confirmation'
import { useSpaceStore } from '../stores/space'
import RelationshipEditor from '../components/RelationshipEditor.vue'
import PageHeader from '../components/PageHeader.vue'
import RelationshipEntryEditor from '../components/RelationshipEntryEditor.vue'
import '../styles/relationships.css'

const route = useRoute(), router = useRouter(), confirmation = useConfirmationStore(), space = useSpaceStore()
const receivedMode = computed(() => route.path.startsWith('/relationships/shared/') || route.query.view === 'received')
const id = computed(() => Number(route.params.id) || undefined)
const archives = ref<RelationshipSummary[]>([]), received = ref<ReceivedRelationshipSummary[]>([])
const search = ref(''), cursor = ref<string | null>(null), listLoading = ref(false), listError = ref('')
const archive = ref<RelationshipArchive>(), shared = ref<ReceivedRelationship>()
const detailLoading = ref(false), detailError = ref(''), actionError = ref(''), busy = ref(false)
const panel = ref<'EXPERIENCE' | 'PREFERENCE' | 'RECORDS' | 'MEMORIES'>('EXPERIENCE')
const records = ref<RelationshipRecord[]>([]), recordsCursor = ref<string | null>(null)
const recordsLoading = ref(false), recordsError = ref(''), memories = ref<RelationshipMemoryList>(), memoryError = ref(''), memoryLoading = ref(false)
const editorOpen = ref(false), editingArchive = ref<RelationshipArchive>()
const entryOpen = ref(false), editingEntry = ref<RelationshipEntry>(), entryRecord = ref<RelationshipRecord>()
const entryKind = ref<'EXPERIENCE' | 'PREFERENCE'>('EXPERIENCE')
const entries = computed(() => archive.value?.entries.filter(e => e.kind === panel.value) ?? [])
let listSerial = 0, detailSerial = 0, recordSerial = 0, memorySerial = 0
let detailAbort: AbortController | undefined, listAbort: AbortController | undefined

async function loadList(more = false) {
  const request = ++listSerial; listAbort?.abort(); listAbort = new AbortController()
  listLoading.value = true; listError.value = ''
  try {
    if (receivedMode.value) {
      received.value = []; received.value = await relationshipsApi.received(listAbort.signal)
    } else {
      const result = await relationshipsApi.list(search.value.trim(), more ? cursor.value ?? undefined : undefined, listAbort.signal)
      if (request === listSerial) {
        archives.value = more ? [...archives.value, ...result.items] : result.items
        cursor.value = result.nextCursor
      }
    }
  } catch (cause) { if (request === listSerial && !listAbort.signal.aborted) listError.value = errorMessage(cause) }
  finally { if (request === listSerial) listLoading.value = false }
}

async function loadDetail() {
  const request = ++detailSerial; detailAbort?.abort(); detailAbort = new AbortController()
  recordSerial++; memorySerial++; archive.value = undefined; shared.value = undefined
  records.value = []; recordsCursor.value = null; memories.value = undefined
  detailError.value = actionError.value = recordsError.value = memoryError.value = ''; detailLoading.value = false
  recordsLoading.value = memoryLoading.value = false; panel.value = 'EXPERIENCE'
  if (!id.value) return
  detailLoading.value = true
  try {
    if (receivedMode.value) {
      const result = await relationshipsApi.receivedDetail(id.value, detailAbort.signal)
      if (request === detailSerial) shared.value = result
    } else {
      const result = await relationshipsApi.get(id.value, detailAbort.signal)
      if (request === detailSerial) { archive.value = result; void loadRecords() }
    }
  } catch (cause) { if (request === detailSerial && !detailAbort.signal.aborted) detailError.value = errorMessage(cause) }
  finally { if (request === detailSerial) detailLoading.value = false }
}

async function loadRecords(more = false) {
  if (!archive.value) return
  const current = archive.value.id, request = ++recordSerial
  recordsLoading.value = true; recordsError.value = ''
  try {
    const result = await relationshipsApi.records(current, more ? recordsCursor.value ?? undefined : undefined)
    if (request === recordSerial && archive.value?.id === current) {
      records.value = more ? [...records.value, ...result.items] : result.items; recordsCursor.value = result.nextCursor
    }
  } catch (cause) { if (request === recordSerial) recordsError.value = errorMessage(cause) }
  finally { if (request === recordSerial) recordsLoading.value = false }
}

async function loadMemories() {
  if (!archive.value) return
  const current = archive.value.id, request = ++memorySerial
  memoryLoading.value = true; memoryError.value = ''; memories.value = undefined
  try {
    const result = await relationshipsApi.memoryList(current)
    if (request === memorySerial && archive.value?.id === current) memories.value = result
  } catch (cause) { if (request === memorySerial) memoryError.value = errorMessage(cause) }
  finally { if (request === memorySerial) memoryLoading.value = false }
}
function choosePanel(value: typeof panel.value) { panel.value = value; if (value === 'MEMORIES') void loadMemories() }
function openEditor(edit = false) { editingArchive.value = edit ? archive.value : undefined; editorOpen.value = true }
function addEntry(kind: 'EXPERIENCE' | 'PREFERENCE', entry?: RelationshipEntry, record?: RelationshipRecord) {
  entryKind.value = kind; editingEntry.value = entry; entryRecord.value = record; entryOpen.value = true
}
async function savedArchive(value: RelationshipArchive) {
  if (id.value === value.id) archive.value = value
  await router.push('/relationships/' + value.id); void loadList()
}
async function savedEntry(value: RelationshipEntry) {
  if (!archive.value) return
  archive.value.entries = [value, ...archive.value.entries.filter(e => e.id !== value.id)]
  archive.value.revision++; panel.value = value.kind; memories.value = undefined; void loadList()
}
async function removeArchive() {
  if (!archive.value || busy.value) return
  const target = archive.value
  if (!(await confirmation.ask({ title: '删除这份关系档案？', message: '初识信息、共同经历和偏好会一起删除，朋友也将无法查看已分享的内容。', confirmLabel: '删除档案', tone: 'danger' }))) return
  busy.value = true; actionError.value = ''
  try { await relationshipsApi.remove(target.id); await router.push('/relationships'); void loadList() }
  catch (cause) { actionError.value = errorMessage(cause) } finally { busy.value = false }
}
async function removeEntry(entry: RelationshipEntry) {
  if (!archive.value || busy.value) return
  const target = archive.value
  if (!(await confirmation.ask({ title: '删除这条内容？', message: '这条内容会从档案中移除，关联的原始记录会保留。', confirmLabel: '删除内容', tone: 'danger' }))) return
  busy.value = true; actionError.value = ''
  try {
    await relationshipsApi.removeEntry(target.id, entry.id)
    if (archive.value?.id === target.id) { archive.value.entries = archive.value.entries.filter(e => e.id !== entry.id); archive.value.revision++; memories.value = undefined }
  } catch (cause) { actionError.value = errorMessage(cause) } finally { busy.value = false }
}
function showRecord(postId: number) { space.postId = postId }
watch(receivedMode, () => void loadList(), { immediate: true })
watch(() => route.fullPath, () => void loadDetail(), { immediate: true })
onBeforeUnmount(() => { listSerial++; detailSerial++; recordSerial++; memorySerial++; listAbort?.abort(); detailAbort?.abort() })
</script>

<template>
  <section class="relationship-page">
    <PageHeader class="relationship-page-heading" eyebrow="把重要的人，好好记住" title="关系档案" description="初次遇见、共同走过的路，还有那些不想忘记的小喜好。">
      <template #actions>
      <button class="button" @click="openEditor()"><Plus :size="17" />新建朋友档案</button>
      </template>
    </PageHeader>
    <nav class="relationship-mode" aria-label="档案范围"><RouterLink to="/relationships" :aria-current="!receivedMode ? 'page' : undefined"><LockKeyhole :size="16" />我的档案</RouterLink><RouterLink to="/relationships?view=received" :aria-current="receivedMode ? 'page' : undefined"><Share2 :size="16" />朋友分享</RouterLink></nav>
    <div class="relationship-layout" :class="{ 'relationship-has-detail': !!id }">
      <aside class="relationship-index" aria-label="朋友档案列表">
        <template v-if="!receivedMode">
          <form class="relationship-index-search" @submit.prevent="loadList()"><label class="sr-only" for="relationship-search">搜索朋友</label><input id="relationship-search" v-model="search" maxlength="80" placeholder="找一位朋友" /><button type="submit" aria-label="搜索朋友" :disabled="listLoading"><Search :size="18" /></button></form>
          <p class="relationship-hint relationship-index-intro">{{ search ? '按朋友称呼查找' : '每一份，都是你的私人记忆索引' }}</p>
          <RouterLink v-for="item in archives" :key="item.id" :to="'/relationships/' + item.id" class="relationship-person" :aria-current="id === item.id ? 'page' : undefined"><span class="relationship-initial">{{ item.friendName.slice(0, 1) }}</span><span><strong>{{ item.friendName }}</strong><small>{{ item.firstMetOn ? item.firstMetOn + ' · 初识' : item.firstMetPlace || '有些小事，慢慢记' }}</small></span></RouterLink>
          <p v-if="!listLoading && !listError && !archives.length" class="relationship-empty">{{ search ? '还没有找到这位朋友，试试其他称呼。' : '从一位朋友开始，留下你们的第一段记忆。' }}</p>
          <button v-if="cursor" class="button button-secondary relationship-load-more" :disabled="listLoading" @click="loadList(true)">继续查看朋友</button>
        </template>
        <template v-else>
          <p class="relationship-index-intro relationship-hint">朋友愿意与你分享的那些片刻</p>
          <RouterLink v-for="item in received" :key="item.id" :to="'/relationships/shared/' + item.id" class="relationship-person" :aria-current="id === item.id ? 'page' : undefined"><span class="relationship-initial">{{ item.ownerName.slice(0, 1) }}</span><span><strong>{{ item.ownerName }}</strong><small>与你分享的记忆</small></span></RouterLink>
          <p v-if="!listLoading && !listError && !received.length" class="relationship-empty">这里会收好朋友主动分享给你的内容。</p>
        </template>
        <p v-if="listLoading" role="status" class="relationship-empty">正在翻开档案…</p>
        <div v-if="listError" class="relationship-error" role="alert">{{ listError }}<button class="text-link" @click="loadList()">重试列表</button></div>
      </aside>
      <div class="relationship-detail">
        <RouterLink v-if="id" :to="receivedMode ? '/relationships?view=received' : '/relationships'" class="relationship-back text-link"><ArrowLeft :size="16" />返回朋友列表</RouterLink>
        <p v-if="detailLoading" role="status" class="relationship-empty">正在整理你们的记忆…</p>
        <div v-else-if="detailError" class="relationship-error" role="alert">{{ detailError }}<button class="text-link" @click="loadDetail">重新打开档案</button></div>
        <template v-else-if="archive && !receivedMode">
          <header class="relationship-friend-heading"><div class="relationship-large-initial">{{ archive.friendName.slice(0, 1) }}</div><div><p class="relationship-eyebrow">一位重要的朋友</p><h2>{{ archive.friendName }}</h2><p class="relationship-hint">{{ archive.canShare ? '已关联 ' + archive.linkedFriendName : archive.friendUserId ? '当前关联不可分享，私密档案仍为你保留' : '只为自己记录，也可以随时关联圈友' }}</p></div><button class="relationship-icon-button" aria-label="编辑朋友档案" :disabled="busy" @click="openEditor(true)"><Pencil :size="18" /></button></header>
          <section class="relationship-meeting" aria-label="初识信息"><div class="relationship-section-heading"><h3>第一次认识</h3><span class="relationship-visibility"><LockKeyhole v-if="archive.meetingVisibility === 'PRIVATE'" :size="13" /><Share2 v-else :size="13" />{{ archive.meetingVisibility === 'PRIVATE' ? '只自己可见' : archive.canShare ? '也给这位朋友看' : '分享已暂停' }}</span></div><p><CalendarDays :size="16" />{{ archive.firstMetOn || '日期还没记下' }}</p><p><MapPin :size="16" />{{ archive.firstMetPlace || '地点可以慢慢补上' }}</p></section>
          <nav class="relationship-panels" aria-label="档案内容"><button :aria-pressed="panel === 'EXPERIENCE'" @click="choosePanel('EXPERIENCE')">共同经历</button><button :aria-pressed="panel === 'PREFERENCE'" @click="choosePanel('PREFERENCE')">朋友偏好</button><button :aria-pressed="panel === 'RECORDS'" @click="choosePanel('RECORDS')">共同记录</button><button :aria-pressed="panel === 'MEMORIES'" @click="choosePanel('MEMORIES')">回忆列表</button></nav>
          <div v-if="actionError" class="relationship-error" role="alert">{{ actionError }}</div>
          <template v-if="panel === 'EXPERIENCE' || panel === 'PREFERENCE'">
            <div class="relationship-section-heading"><h3>{{ panel === 'EXPERIENCE' ? '一起经历过的小事' : '记住朋友的小喜好' }}</h3><button class="button button-secondary" :disabled="busy" @click="addEntry(panel)"><Plus :size="16" />{{ panel === 'EXPERIENCE' ? '添加共同经历' : '添加朋友偏好' }}</button></div>
            <p v-if="!entries.length" class="relationship-empty">{{ panel === 'EXPERIENCE' ? '一顿饭、一次旅行，或一个难忘的下午，都值得留在这里。' : '爱吃的食物、循环播放的歌、想去的地方，下一次见面时就能用上。' }}</p>
            <article v-for="entry in entries" :key="entry.id" class="relationship-entry"><div class="relationship-section-heading"><span v-if="entry.category" class="relationship-category">{{ entry.category }}</span><span v-else class="relationship-entry-date">{{ entry.occurredOn || '某个难忘的日子' }}</span><span class="relationship-visibility"><LockKeyhole v-if="entry.visibility === 'PRIVATE'" :size="13" /><Share2 v-else :size="13" />{{ entry.visibility === 'PRIVATE' ? '只自己可见' : archive.canShare ? '也给这位朋友看' : '分享已暂停' }}</span></div><h4>{{ entry.title }}</h4><p v-if="entry.body" class="relationship-entry-body">{{ entry.body }}</p><p v-if="entry.location" class="relationship-meta"><MapPin :size="14" />{{ entry.location }}</p><button v-if="entry.postId" class="text-link relationship-record-link" @click="showRecord(entry.postId)"><BookHeart :size="15" />{{ entry.postTitle }}</button><div class="relationship-entry-actions"><button :aria-label="'编辑：' + entry.title" :disabled="busy" @click="addEntry(entry.kind, entry)"><Pencil :size="15" />编辑</button><button :aria-label="'删除：' + entry.title" :disabled="busy" @click="removeEntry(entry)"><Trash2 :size="15" />删除</button></div></article>
          </template>
          <template v-else-if="panel === 'RECORDS'">
            <h3>共同参与过的记录</h3><p class="relationship-hint">双方发表、共同补充或评论过，且现在仍能一起查看的记录。</p>
            <p v-if="!archive.canShare" class="relationship-empty">关联当前有共同圈子的朋友后，这里会自动整理你们一起参与的记录。</p>
            <p v-else-if="!records.length && !recordsLoading && !recordsError" class="relationship-empty">还没有找到共同参与的记录。你也可以在共同经历里手动关联一条故事。</p>
            <article v-for="record in records" :key="record.id" class="relationship-entry"><p class="relationship-meta">{{ record.occurredOn || '日期待补' }}<span v-if="record.location"> · {{ record.location }}</span></p><button class="relationship-record-title" @click="showRecord(record.id)">{{ record.title }}</button><p class="relationship-entry-body">{{ record.excerpt }}</p><button class="text-link" @click="addEntry('EXPERIENCE', undefined, record)"><Plus :size="15" />记入共同经历</button></article>
            <p v-if="recordsLoading" role="status">正在寻找共同记录…</p><div v-if="recordsError" class="relationship-error" role="alert">{{ recordsError }}<button class="text-link" @click="loadRecords(!!recordsCursor)">重试共同记录</button></div><button v-if="recordsCursor" class="button button-secondary" :disabled="recordsLoading" @click="loadRecords(true)">继续翻看共同记录</button>
          </template>
          <template v-else>
            <div class="relationship-section-heading"><h3>你们的回忆列表</h3><button class="text-link" :disabled="memoryLoading" @click="loadMemories">重新整理</button></div><p class="relationship-hint">按经历日期串起初识、共同经历与共同记录，留给以后慢慢回看。</p><p v-if="memoryLoading" role="status">正在串起这些片刻…</p><div v-if="memoryError" class="relationship-error" role="alert">{{ memoryError }}<button class="text-link" @click="loadMemories">重试回忆列表</button></div><p v-if="memories && !memories.items.length" class="relationship-empty">先留下一点初识信息，或添加一段共同经历吧。</p><ol v-if="memories?.items.length" class="relationship-memory-list"><li v-for="item in memories.items" :key="item.key"><p class="relationship-meta">{{ item.occurredOn || '日期待补' }} · {{ item.source === 'MEETING' ? '初识' : item.source === 'EXPERIENCE' ? '共同经历' : '共同记录' }}</p><h4>{{ item.title }}</h4><p v-if="item.body" class="relationship-entry-body">{{ item.body }}</p><p v-if="item.location" class="relationship-meta">{{ item.location }}</p><button v-if="item.postId" class="text-link" @click="showRecord(item.postId)">打开原始记录</button></li></ol><p v-if="memories && (memories.hasMoreEntries || memories.nextRecordsCursor)" class="relationship-callout">本页整理最近 50 条经历与 50 条共同记录。更早的内容可到对应栏目继续翻看。</p>
          </template>
          <footer class="relationship-detail-footer"><span><LockKeyhole :size="14" />未分享的内容始终只属于你</span><button :disabled="busy" @click="removeArchive">删除档案</button></footer>
        </template>
        <template v-else-if="shared && receivedMode">
          <header class="relationship-friend-heading"><div class="relationship-large-initial">{{ shared.ownerName.slice(0, 1) }}</div><div><p class="relationship-eyebrow">来自朋友的一点心意</p><h2>{{ shared.ownerName }} 的分享</h2><p class="relationship-hint">这些内容由朋友主动与你分享。</p></div></header>
          <section v-if="shared.firstMetOn || shared.firstMetPlace" class="relationship-meeting" aria-label="朋友分享的初识"><h3>第一次认识</h3><p v-if="shared.firstMetOn"><CalendarDays :size="16" />{{ shared.firstMetOn }}</p><p v-if="shared.firstMetPlace"><MapPin :size="16" />{{ shared.firstMetPlace }}</p></section>
          <article v-for="entry in shared.entries" :key="entry.id" class="relationship-entry"><p class="relationship-meta">{{ entry.category || '共同经历' }}<span v-if="entry.occurredOn"> · {{ entry.occurredOn }}</span></p><h3>{{ entry.title }}</h3><p class="relationship-entry-body">{{ entry.body }}</p><p v-if="entry.location" class="relationship-meta">{{ entry.location }}</p><button v-if="entry.postId" class="text-link" @click="showRecord(entry.postId)">{{ entry.postTitle }}</button></article>
        </template>
        <div v-else-if="!id" class="relationship-welcome"><div class="relationship-welcome-art"><span></span><span></span><Heart :size="32" /></div><h2>{{ receivedMode ? '有人和你一起记得' : '每个重要的人，都有一页' }}</h2><p>{{ receivedMode ? '选择一位朋友，看看对方与你分享的记忆。' : '不必一次记全。从第一次见面、一道喜欢的菜，或一起走过的一段路开始。' }}</p><button v-if="!receivedMode" class="button" @click="openEditor()"><Users :size="17" />记下一位朋友</button><p class="relationship-private-note"><LockKeyhole :size="14" />默认只自己可见，分享由你逐条决定</p></div>
      </div>
    </div>
    <RelationshipEditor :open="editorOpen" :archive="editingArchive" @close="editorOpen = false" @saved="savedArchive" />
    <RelationshipEntryEditor v-if="archive" :open="entryOpen" :archive-id="archive.id" :can-share="archive.canShare" :kind="entryKind" :entry="editingEntry" :record="entryRecord" :records="records" @close="entryOpen = false" @saved="savedEntry" />
  </section>
</template>
