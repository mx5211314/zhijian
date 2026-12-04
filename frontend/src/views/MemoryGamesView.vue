<script setup lang="ts">
import AppSelect from '../components/AppSelect.vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ArrowLeft, Camera, Check, Clock3, Eye, Link2, LoaderCircle, Plus, Send } from '@lucide/vue'
import { useRoute, useRouter } from 'vue-router'
import BaseModal from '../components/BaseModal.vue'
import MemoryGameCard from '../components/MemoryGameCard.vue'
import { api, errorMessage } from '../lib/api'
import {
  gameDateText,
  isRevealDue,
  isoDateTime,
  localDateTime,
  materialToInput,
  memoryGames,
  revealPercent,
  statusText,
  submissionAnswers,
  type MemoryGame,
  type MemoryGameDetail,
  type MemoryGameInput,
  type MemoryGameItem,
  type MemoryGameMaterial,
  type MemoryGameKind,
} from '../lib/memory-games'
import type { Circle } from '../types'
import '../styles/memory-games.css'

const route = useRoute()
const router = useRouter()
const circleId = computed(() => Number(route.params.id))
const gameId = computed(() => Number(route.params.gameId) || undefined)
const circle = ref<Circle>()
const games = ref<MemoryGame[]>([])
const detail = ref<MemoryGameDetail>()
const materials = ref<MemoryGameMaterial[]>([])
const loading = ref(false), busy = ref(false), error = ref(''), notice = ref('')
const cursor = ref<number | string | null>(null)
const currentTime = ref(Date.now())
const photoRevealed = ref<Record<string, boolean>>({})
const answers = ref<Record<string, string>>({})
const storyAnswers = ref<Record<string, string>>({})
const editorOpen = ref(false), editing = ref(false)
const kind = ref<MemoryGameKind>('PHOTO_GUESS'), title = ref(''), prompt = ref(''), revealAt = ref('')
const selectedMaterialIds = ref<string[]>([])
let serial = 0
const timer = window.setInterval(() => { currentTime.value = Date.now() }, 10000)
onBeforeUnmount(() => { serial++; window.clearInterval(timer) })
const game = computed(() => detail.value?.game)
const manager = computed(() => circle.value?.myRole === 'OWNER' || circle.value?.myRole === 'ADMIN')
const due = computed(() => !!game.value && isRevealDue(game.value.revealAt, currentTime.value))
const revealed = computed(() => game.value?.status === 'REVEALED')
const availableMaterials = computed(() => materials.value.filter((item) => item.kind === (kind.value === 'PHOTO_GUESS' ? 'PHOTO' : 'STORY')))
function resetDetail(next: MemoryGameDetail) {
  detail.value = next; photoRevealed.value = {}; answers.value = {}; storyAnswers.value = {}
  for (const item of next.items) {
    const key = String(item.id)
    answers.value[key] = next.mySubmission?.answers[item.position] ?? ''
    storyAnswers.value[key] = next.mySubmission?.answers[item.position] ?? ''
  }
}
async function load(more = false) {
  const request = ++serial, scope = circleId.value
  loading.value = true; error.value = ''; notice.value = ''
  try {
    const [nextCircle, result] = await Promise.all([
      api.circle(scope),
      gameId.value ? memoryGames.detail(scope, gameId.value, more ? (detail.value?.nextCursor ?? undefined) : undefined) : memoryGames.list(scope, more ? (cursor.value ?? undefined) : undefined),
    ])
    if (request !== serial) return
    circle.value = nextCircle
    if ('game' in result) {
      if (more && detail.value) detail.value = { ...result, items: [...detail.value.items, ...result.items] }
      else resetDetail(result)
    } else { games.value = more ? [...games.value, ...result.items] : result.items; cursor.value = result.nextCursor }
  } catch (cause) { if (request === serial) error.value = errorMessage(cause) }
  finally { if (request === serial) loading.value = false }
}
watch([circleId, gameId], () => { detail.value = undefined; games.value = []; cursor.value = null; void load() }, { immediate: true })
async function loadMaterials() { try { materials.value = await memoryGames.materials(circleId.value) } catch { materials.value = [] } }
function openEditor(edit = false) {
  editing.value = edit; kind.value = edit ? (game.value?.kind ?? 'PHOTO_GUESS') : 'PHOTO_GUESS'; title.value = edit ? (game.value?.title ?? '') : ''; prompt.value = edit ? (game.value?.prompt ?? '') : ''; revealAt.value = edit ? localDateTime(game.value?.revealAt ?? '') : localDateTime(new Date(Date.now() + 86400000).toISOString()); selectedMaterialIds.value = []; editorOpen.value = true; void loadMaterials()
}
function toggleMaterial(id: string) { selectedMaterialIds.value = selectedMaterialIds.value.includes(id) ? selectedMaterialIds.value.filter((value) => value !== id) : [...selectedMaterialIds.value, id] }
function editorInput(): MemoryGameInput { return { title: title.value.trim(), prompt: prompt.value.trim(), kind: kind.value, revealAt: isoDateTime(revealAt.value), items: availableMaterials.value.filter((item) => selectedMaterialIds.value.includes(item.id)).map(materialToInput) } }
async function saveGame() {
  if (busy.value || !title.value.trim() || !prompt.value.trim()) return
  busy.value = true; error.value = ''
  try { const input = editorInput(); const next = editing.value && game.value ? await memoryGames.edit(circleId.value, game.value.id, game.value.revision, input) : await memoryGames.create(circleId.value, input); editorOpen.value = false; resetDetail(next); await router.push('/circles/' + circleId.value + '/memory-games/' + next.game.id) }
  catch (cause) { error.value = errorMessage(cause) } finally { busy.value = false }
}
function revealPhoto(item: MemoryGameItem) { photoRevealed.value[String(item.id)] = true }
async function submit() {
  if (busy.value || !game.value || !game.value.canSubmit || revealed.value) return
  busy.value = true; error.value = ''
  try { resetDetail(await memoryGames.submit(circleId.value, game.value.id, detail.value?.mySubmission?.revision ?? 0, submissionAnswers(detail.value?.items ?? [], game.value.kind === 'PHOTO_GUESS' ? answers.value : storyAnswers.value))); notice.value = '你的答案已保存，揭晓前仍可以修改。' }
  catch (cause) { error.value = errorMessage(cause) } finally { busy.value = false }
}
async function reveal() {
  if (busy.value || !game.value || !game.value.canReveal || !due.value) return
  busy.value = true; error.value = ''
  try { resetDetail(await memoryGames.reveal(circleId.value, game.value.id, game.value.revision)); notice.value = '答案已揭晓，故事也一起展开了。' }
  catch (cause) { error.value = errorMessage(cause) } finally { busy.value = false }
}
</script>

<template>
  <div class="memory-games-page space-y-5">
    <RouterLink :to="gameId ? '/circles/' + circleId + '/memory-games' : '/circles/' + circleId" class="text-link"><ArrowLeft :size="13" />{{ gameId ? '返回回忆小游戏' : '回到圈子' }}</RouterLink>
    <header class="flex flex-wrap items-start justify-between gap-3"><div><p class="eyebrow">{{ circle?.name || '圈内' }} · 让熟悉的故事再玩一次</p><h1 class="page-title">{{ game?.title || '回忆小游戏' }}</h1></div><div class="flex flex-wrap gap-2"><button class="button button-small" :disabled="loading || busy" @click="load()">刷新</button><button v-if="!gameId && manager && circle?.status === 'ACTIVE'" class="button button-primary button-small" :disabled="busy" @click="openEditor()"><Plus :size="14" />发起小游戏</button><button v-if="game?.canEdit" class="button button-small" :disabled="busy" @click="openEditor(true)">编辑</button></div></header>
    <p v-if="error" class="error-text" role="alert">{{ error }}</p><p v-if="notice" class="text-sm text-[#587247]" role="status">{{ notice }}</p>
    <template v-if="!gameId"><section class="memory-games-intro paper-panel p-5"><div class="flex items-start gap-3"><span class="memory-game-chip"><Camera :size="13" />猜照片</span><span class="memory-game-chip"><Link2 :size="13" />故事配对</span></div><p class="mt-3 text-sm leading-7 text-[#65715f]">出题人从圈内已有照片和故事里挑选素材，先让朋友猜一猜；到了揭晓时间，正确答案和照片背后的故事一起出现。</p></section><div :aria-busy="loading" role="status" v-if="loading && !games.length" class="loading"><LoaderCircle :size="18" class="spinner" />正在翻看小游戏…</div><RouterLink v-for="item in games" :key="item.id" :to="'/circles/' + circleId + '/memory-games/' + item.id" class="block"><MemoryGameCard :game="item" /></RouterLink><p v-if="!loading && !games.length" class="paper-panel p-8 text-center text-sm text-[#656e5c]">还没有小游戏，发起一个让朋友猜猜看。</p><button v-if="cursor !== null" class="button w-full" :disabled="loading" @click="load(true)">再看一些</button></template>
    <template v-else-if="detail && game"><section class="paper-panel p-5 space-y-3"><div class="flex flex-wrap items-center gap-2 text-xs text-[#687462]"><span class="memory-game-chip">{{ game.kind === 'PHOTO_GUESS' ? '猜照片' : '故事配对' }}</span><span>{{ statusText(game) }}</span><span>·</span><span><Clock3 :size="13" class="inline" /> {{ gameDateText(game.revealAt) }}揭晓</span></div><p class="post-text">{{ game.prompt }}</p><p v-if="!due && !revealed" class="memory-game-muted">先凭记忆写下答案，到了揭晓时间再回来看看。</p><p v-if="due && !revealed" class="memory-game-muted">揭晓时间到了，出题人可以现在打开答案。</p><button v-if="game.canReveal && due && !revealed" class="button button-primary button-small" :disabled="busy" @click="reveal"><Eye :size="14" />揭晓答案</button></section>
      <section v-if="game.kind === 'PHOTO_GUESS'" class="paper-panel p-5 space-y-4"><h2 class="text-base text-[#587247]">猜猜这张照片</h2><div class="memory-game-photo-grid"><article v-for="item in detail.items" :key="item.id" class="memory-game-photo"><div class="memory-game-photo__stage"><img v-if="item.media?.url" class="memory-game-photo__image" :src="item.media.url" alt="圈内回忆照片" :style="{ clipPath: 'inset(0 0 ' + (100 - revealPercent(item, revealed || photoRevealed[String(item.id)] === true)) + '% 0)' }" /><div v-if="!revealed && !photoRevealed[String(item.id)]" class="memory-game-photo__mask">局部揭晓</div></div><div class="memory-game-photo__caption"><label class="field"><span class="field-label">{{ item.clue || item.target || '你猜：时间、地点或人物？' }}</span><input v-model="answers[String(item.id)]" class="input" :disabled="revealed" placeholder="写下你的答案" /></label><button v-if="!revealed && !photoRevealed[String(item.id)]" class="button button-small mt-2" type="button" @click="revealPhoto(item)">再揭晓一点</button><p v-if="revealed" class="memory-game-result__answer mt-2">正确答案：{{ item.answer }}</p></div></article></div></section>
      <section v-else class="paper-panel p-5 space-y-3"><h2 class="text-base text-[#587247]">把故事和它的主人公配起来</h2><div v-for="item in detail.items" :key="item.id" class="memory-game-story-row"><div><strong class="block text-sm text-[#526d40]">{{ item.clue || '这段故事' }}</strong><span class="memory-game-muted">{{ item.story || '你觉得它属于谁，或发生在哪件事里？' }}</span></div><input v-model="storyAnswers[String(item.id)]" class="input" :disabled="revealed" placeholder="写下对应的人或事件" /><p v-if="revealed" class="memory-game-result__answer">正确答案：{{ item.answer }}</p></div></section>
      <section v-if="game.canSubmit && !revealed" class="paper-panel p-5 space-y-3"><p class="memory-game-muted">只有你提交的答案会被保存；出题人主动选择的素材才会出现在本局里。</p><button class="button button-primary" :disabled="busy" @click="submit"><Send :size="14" />保存我的答案</button></section><section v-if="revealed" class="memory-game-result paper-panel p-5 space-y-3"><h2 class="text-base text-[#805a3e]">答案揭晓</h2><p v-if="detail.mySubmission?.score != null" class="memory-game-result__answer">你答对了 {{ detail.mySubmission.score }} / {{ game.itemCount }} 题</p><div v-for="item in detail.items" :key="item.id"><p class="memory-game-result__answer">{{ item.clue }}：{{ item.answer }}</p><p v-if="item.story" class="post-text">{{ item.story }}</p></div></section></template>
    <div :aria-busy="loading" role="status" v-if="loading && gameId && !detail" class="loading"><LoaderCircle :size="18" class="spinner" />正在翻开小游戏…</div>
  </div>
  <BaseModal :open="editorOpen" :title="editing ? '编辑回忆小游戏' : '发起回忆小游戏'" :busy="busy" wide @close="editorOpen = false"><form :aria-busy="busy" class="space-y-4" @submit.prevent="saveGame"><label class="field"><span class="field-label">小游戏标题</span><input v-model="title" class="input" required maxlength="100" placeholder="比如：这是哪一次出发？" /></label><label class="field"><span class="field-label">给朋友的提示</span><textarea v-model="prompt" required maxlength="2000" rows="3" placeholder="让大家知道要猜什么…" /></label><label class="field"><span class="field-label">玩法</span><AppSelect v-model="kind" class="input"><option value="PHOTO_GUESS">猜照片：时间、地点或人物</option><option value="STORY_MATCH">故事配对：人物、事件或一句话</option></AppSelect></label><label class="field"><span class="field-label">揭晓时间</span><input v-model="revealAt" class="input" required type="datetime-local" /></label><div><div class="flex items-center justify-between gap-3"><span class="field-label">选择获准展示的素材</span><span class="memory-game-muted">已选 {{ selectedMaterialIds.length }} 个</span></div><p class="memory-game-muted mt-1">参与者只能看到这里选中的内容。</p><div class="memory-game-materials mt-3"><button v-for="material in availableMaterials" :key="material.id" type="button" class="memory-game-material text-left" :class="{ 'is-selected': selectedMaterialIds.includes(material.id) }" @click="toggleMaterial(material.id)"><img v-if="material.media?.url" :src="material.media.url" alt="" /><span class="memory-game-material__body"><strong class="memory-game-material__title">{{ material.title }}</strong><span class="memory-game-material__summary">{{ material.summary }}</span><span class="memory-game-muted">{{ material.authorName }}</span></span><Check v-if="selectedMaterialIds.includes(material.id)" :size="17" aria-label="已选择" /></button><p v-if="!availableMaterials.length" class="memory-game-muted">暂时没有可选择的{{ kind === 'PHOTO_GUESS' ? '照片' : '故事' }}素材。</p></div></div><div class="flex justify-end gap-2"><button type="button" class="button" :disabled="busy" @click="editorOpen = false">取消</button><button type="submit" class="button button-primary" :disabled="busy || !title.trim() || !prompt.trim()"><Check :size="14" />{{ editing ? '保存修改' : '创建小游戏' }}</button></div></form></BaseModal>
</template>
