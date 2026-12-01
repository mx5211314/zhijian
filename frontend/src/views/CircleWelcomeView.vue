<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ArrowLeft, ArrowRight, BookOpen, Camera, HeartHandshake, Leaf, LoaderCircle, LockKeyhole, Pencil, Sparkles, Users } from '@lucide/vue'
import { errorMessage } from '../lib/api'
import { circleWelcome, welcomeAccessLost, welcomeConflict, type IntroductionCard, type MyIntroduction, type WelcomePage } from '../lib/circle-welcome'
import { useAuthStore } from '../stores/auth'
import { useSpaceStore } from '../stores/space'
import { useConfirmationStore } from '../stores/confirmation'
import Avatar from '../components/Avatar.vue'
import WelcomeEditor from '../components/WelcomeEditor.vue'
import IntroductionEditor from '../components/IntroductionEditor.vue'
import '../styles/circle-welcome.css'
const route = useRoute(), auth = useAuthStore(), space = useSpaceStore(), confirmation = useConfirmationStore()
const circleId = computed(() => Number(route.params.id))
const page = ref<WelcomePage>(), cards = ref<IntroductionCard[]>([]), cursor = ref<number | null>(null)
const loading = ref(false), moreBusy = ref(false), withdrawing = ref(false), error = ref(''), cardsError = ref(''), actionError = ref('')
const editing = ref(false), introducing = ref(false)
const active = computed(() => page.value?.status === 'ACTIVE')
let generation = 0, listVersion = 0
function unavailable() {
  generation++; listVersion++
  page.value = undefined; cards.value = []; cursor.value = null
  editing.value = introducing.value = loading.value = moreBusy.value = withdrawing.value = false
  error.value = '这个圈子暂时无法访问，请确认你仍是圈内成员。'; cardsError.value = actionError.value = ''
}
async function load() {
  const version = ++generation, target = circleId.value
  listVersion++; loading.value = true; error.value = ''; cardsError.value = ''
  page.value = undefined; cards.value = []; cursor.value = null
  try {
    const result = await circleWelcome.get(target)
    if (version !== generation) return
    page.value = result
    if (result.status !== 'ACTIVE') editing.value = introducing.value = false
    await loadCards(false)
  } catch (cause) {
    if (version !== generation) return
    page.value = undefined; cards.value = []; editing.value = introducing.value = false
    error.value = errorMessage(cause)
  } finally { if (version === generation) loading.value = false }
}
async function loadCards(more = false) {
  const version = ++listVersion, current = generation, target = circleId.value
  moreBusy.value = true; cardsError.value = ''
  try {
    const result = await circleWelcome.introductions(target, more ? cursor.value ?? undefined : undefined)
    if (version !== listVersion || current !== generation) return
    cards.value = more ? [...new Map([...cards.value, ...result.items].map(row => [row.id, row])).values()] : result.items
    cursor.value = result.nextCursor ?? null
  } catch (cause) {
    if (version !== listVersion || current !== generation) return
    if (welcomeAccessLost(cause)) unavailable()
    else cardsError.value = errorMessage(cause)
  } finally { if (version === listVersion) moreBusy.value = false }
}
watch(circleId, () => {
  page.value = undefined; cards.value = []; cursor.value = null
  editing.value = introducing.value = withdrawing.value = false; actionError.value = ''
  void load()
}, { immediate: true })
watch(() => space.refreshKey, () => { void load() })
function refreshOnFocus() { if (!withdrawing.value) void load() }
window.addEventListener('focus', refreshOnFocus)
onBeforeUnmount(() => { generation++; listVersion++; window.removeEventListener('focus', refreshOnFocus) })
function saved(result: WelcomePage) { page.value = result; editing.value = false; space.message('欢迎页已更新') }
function introduced(result: MyIntroduction) {
  if (!page.value) return
  page.value = { ...page.value, myIntroduction: result.card, introductionRevision: result.revision }
  introducing.value = false; actionError.value = ''; space.message('介绍卡已发布，圈内朋友可以认识你了')
  void loadCards()
}
async function reload() {
  editing.value = introducing.value = false
  await load()
}
async function withdraw() {
  if (!page.value?.myIntroduction || withdrawing.value || !active.value) return
  const target = circleId.value, current = generation, revision = page.value.introductionRevision
  if (!await confirmation.ask({ title: '撤下自己的介绍卡？', message: '圈内成员将不再看到这张介绍卡。之后可以重新填写并自愿发布。', confirmLabel: '撤下介绍卡', tone: 'danger' })) return
  if (current !== generation || target !== circleId.value || withdrawing.value) return
  withdrawing.value = true; actionError.value = ''
  try {
    const result = await circleWelcome.withdraw(target, revision)
    if (current !== generation || !page.value) return
    page.value = { ...page.value, myIntroduction: null, introductionRevision: result.revision }
    cards.value = cards.value.filter(row => row.user.id !== auth.user?.id)
    space.message('介绍卡已撤下')
    void loadCards()
  } catch (cause) {
    if (current !== generation) return
    if (welcomeAccessLost(cause)) unavailable()
    else { actionError.value = errorMessage(cause); if (welcomeConflict(cause)) await load() }
  } finally { if (current === generation) withdrawing.value = false }
}
function openPost(postId: number) { space.postId = postId }
function openComposer() { space.openComposer('NOTE', circleId.value) }
</script>
<template>
  <div class="circle-welcome">
    <RouterLink :to="'/circles/' + circleId" class="text-link welcome-back"><ArrowLeft :size="14" />回到圈子</RouterLink>
    <p v-if="error" class="error-text" role="alert">{{ error }}</p>
    <button v-if="error" class="button mt-4" :disabled="loading" @click="load">重新载入欢迎页</button>
    <div :aria-busy="loading" v-if="loading && !page" class="loading" role="status"><LoaderCircle :size="18" class="spinner" />正在准备欢迎页…</div>
    <main v-if="page">
      <header class="welcome-hero">
        <div class="welcome-hero-copy"><span class="welcome-eyebrow"><Leaf :size="15" />{{ page.circleName }} · 新人欢迎页</span><h1>{{ page.title }}</h1><p>先读几段故事，再慢慢认识这里的朋友。<br />不必急着发言，按自己的节奏来。</p><span class="welcome-privacy"><LockKeyhole :size="12" />只有圈内成员可以看到</span></div>
        <div class="welcome-hero-art" aria-hidden="true"><span class="welcome-art-sun"></span><span class="welcome-art-hill one"></span><span class="welcome-art-hill two"></span><span class="welcome-art-note"><HeartHandshake :size="36" /><i>很高兴，在这里遇见你。</i></span><span class="welcome-art-leaf"><Leaf :size="60" :stroke-width="1" /></span></div>
      </header>
      <div class="welcome-toolbar"><p v-if="!active" class="field-hint">圈子已归档，欢迎页和介绍卡仍可阅读。</p><p v-else class="field-hint">这里是我们的起点，也是一份慢慢补全的相识指南。</p><button v-if="page.canManage && active && !editing" class="button button-small" @click="editing = true"><Pencil :size="13" />编辑欢迎页</button></div>
      <WelcomeEditor v-if="editing && active" :key="page.circleId" :page="page" @saved="saved" @close="editing = false" @unavailable="unavailable" @reload="reload" />
      <div v-else class="welcome-layout">
        <div class="welcome-main">
          <section class="paper-panel welcome-section" aria-labelledby="welcome-story"><span class="welcome-section-number">01 · 关于这里</span><h2 id="welcome-story"><BookOpen :size="18" />我们的故事，从这里开始</h2><p class="welcome-prose">{{ page.introduction || '圈子的故事还在慢慢补全。先看看朋友们留下的日常，也许就能找到熟悉的片段。' }}</p><div class="welcome-relationships"><h3>大家是怎样相识的</h3><p class="welcome-prose">{{ page.relationships || '关于大家的相识，等管理员慢慢讲给你听。' }}</p></div></section>
          <section class="paper-panel welcome-section" aria-labelledby="welcome-featured"><span class="welcome-section-number">02 · 从这里看起</span><h2 id="welcome-featured"><Sparkles :size="18" />先读这几段故事</h2><p class="welcome-muted">朋友挑选的记录，帮你更快熟悉这里。</p><ol v-if="page.featured.length" class="welcome-featured"><li v-for="(item, index) in page.featured" :key="item.postId"><button :disabled="!item.available" class="welcome-feature-button" @click="openPost(item.postId)"><span class="welcome-feature-index">{{ String(index + 1).padStart(2, '0') }}</span><span><strong>{{ item.title }}</strong><span class="welcome-feature-excerpt">{{ item.excerpt }}</span><span v-if="item.note" class="welcome-recommendation">{{ item.note }}</span></span><ArrowRight v-if="item.available" :size="17" /></button><p v-if="!item.available" class="field-hint">这条精选暂时无法查看，管理员可以更换。</p></li></ol><p v-else class="welcome-empty">精选故事还在挑选中。你也可以先逛逛圈内记录。</p><RouterLink :to="'/circles/' + circleId" class="text-link">看看圈内全部记录<ArrowRight :size="14" /></RouterLink></section>
        </div>
        <aside class="welcome-aside">
          <section class="welcome-conventions paper-panel welcome-section" aria-labelledby="welcome-conventions"><span class="welcome-section-number">03 · 一起爱护这里</span><h2 id="welcome-conventions"><HeartHandshake :size="18" />圈内约定</h2><p class="welcome-prose">{{ page.conventions || '管理员还没有补充圈内约定。发布含有他人的照片、转发圈内内容之前，记得先征求当事人的同意。' }}</p></section>
          <section class="paper-panel welcome-section welcome-first-step"><h2>选一个轻松的开始</h2><RouterLink :to="{ path: '/circles/' + circleId, query: { tab: 'photos' } }" class="welcome-start-link"><Camera :size="17" /><span>翻翻圈子相册<small>从照片里，找到共同的话题</small></span><ArrowRight :size="14" /></RouterLink><button v-if="active" type="button" class="welcome-start-link" @click="openComposer"><Pencil :size="17" /><span>留下一条日常<small>一句近况，也值得被记录</small></span><ArrowRight :size="14" /></button></section>
        </aside>
      </div>
      <section class="paper-panel welcome-section welcome-introductions" aria-labelledby="welcome-friends">
        <div class="welcome-section-head"><div><span class="welcome-section-number">04 · 慢慢认识彼此</span><h2 id="welcome-friends"><Users :size="18" />认识新朋友</h2></div><button v-if="active && !introducing" class="button button-small" :disabled="withdrawing" @click="introducing = true">{{ page.myIntroduction ? '修改我的介绍' : '写张自我介绍卡' }}</button></div>
        <p class="welcome-muted">介绍完全自愿。写下你愿意分享的部分，让圈内的朋友认识你。</p>
        <IntroductionEditor v-if="introducing && active" :key="page.circleId" :circle-id="page.circleId" :card="page.myIntroduction" :revision="page.introductionRevision" :default-name="auth.user?.displayName ?? ''" @saved="introduced" @close="introducing = false" @unavailable="unavailable" @reload="reload" />
        <div v-else-if="page.myIntroduction" class="welcome-mine"><span>我的介绍已向圈内成员展示 · {{ page.myIntroduction.name }}</span><button v-if="active" class="text-link" :disabled="withdrawing" @click="withdraw">{{ withdrawing ? '正在撤下…' : '撤下我的介绍' }}</button></div>
        <p v-if="actionError" class="error-text mt-4" role="alert">{{ actionError }}</p>
        <p v-if="cardsError" class="error-text mt-4" role="alert">{{ cardsError }} <button class="text-link" :disabled="moreBusy" @click="loadCards()">重新读取介绍卡</button></p>
        <div v-if="cards.length" class="welcome-card-grid"><article v-for="card in cards" :key="card.id" class="welcome-friend-card" :data-introduction-id="card.id"><div class="welcome-friend-heading"><Avatar :user="card.user" :size="38" /><div><h3>{{ card.name }}</h3><span v-if="card.name !== card.user.displayName">{{ card.user.displayName }}</span></div><span v-if="card.user.id === auth.user?.id" class="welcome-me-label">我</span></div><p v-if="card.relationship" class="welcome-card-relation">{{ card.relationship }}</p><p v-if="card.about" class="welcome-prose">{{ card.about }}</p><p v-if="card.interests" class="welcome-card-interests"><Leaf :size="13" />{{ card.interests }}</p></article></div>
        <p v-else-if="!moreBusy && !cardsError" class="welcome-empty">还没有人留下介绍卡。你可以做第一个，也可以先安静地逛逛。</p>
        <p v-if="moreBusy" class="loading" role="status"><LoaderCircle :size="16" class="spinner" />正在认识圈内朋友…</p>
        <button v-if="cursor" class="button mt-4" :disabled="moreBusy" @click="loadCards(true)">认识更多朋友</button>
      </section>
      <p class="welcome-footer"><Leaf :size="13" />无需一次读完，熟悉彼此可以慢慢来。</p>
    </main>
  </div>
</template>
