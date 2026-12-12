<script setup lang="ts">
import AppSelect from '../components/AppSelect.vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { isAxiosError } from 'axios'
import { ArrowLeft, Camera, Check, Clock3, Eye, Link2, LoaderCircle, Plus, Send } from '@lucide/vue'
import { useRoute, useRouter } from 'vue-router'
import BaseModal from '../components/BaseModal.vue'
import PageHeader from '../components/PageHeader.vue'
import MemoryGameCard from '../components/MemoryGameCard.vue'
import { useConfirmationStore } from '../stores/confirmation'
import { allowEditorNavigation, registerUnsavedEditor } from '../lib/unsaved-changes'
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
  type MemoryGameItemInput,
} from '../lib/memory-games'
import type { Circle } from '../types'
import '../styles/memory-games.css'

const route = useRoute()
const router = useRouter()
const confirmation = useConfirmationStore()
const circleId = computed(() => Number(route.params.id))
const gameId = computed(() => Number(route.params.gameId) || undefined)
const circle = ref<Circle>()
const games = ref<MemoryGame[]>([])
const detail = ref<MemoryGameDetail>()
const materials = ref<MemoryGameMaterial[]>([])
const loading = ref(false),
  busy = ref(false),
  error = ref(''),
  notice = ref('')
const cursor = ref<number | string | null>(null)
const currentTime = ref(Date.now())
const photoRevealed = ref<Record<string, boolean>>({})
const answers = ref<Record<string, string>>({})
const storyAnswers = ref<Record<string, string>>({})
const editorOpen = ref(false),
  editing = ref(false)
const kind = ref<MemoryGameKind>('PHOTO_GUESS'),
  title = ref(''),
  prompt = ref(''),
  revealAt = ref('')
const selectedMaterialIds = ref<string[]>([])
const questions = ref<Record<string, MemoryGameItemInput>>({})
const editorLoading = ref(false),
  editorError = ref('')
const editorBaseline = ref(''),
  answerBaseline = ref(''),
  retryMore = ref(false)
let serial = 0,
  editorSerial = 0
const editorSnapshot = () =>
  JSON.stringify([
    kind.value,
    title.value,
    prompt.value,
    revealAt.value,
    selectedMaterialIds.value,
    selectedMaterialIds.value.map((id) => questions.value[id]),
  ])
const answerSnapshot = () => JSON.stringify([answers.value, storyAnswers.value])
const unregister = registerUnsavedEditor({
  active: () => editorOpen.value || !!detail.value,
  dirty: () =>
    editorOpen.value
      ? editorSnapshot() !== editorBaseline.value
      : answerSnapshot() !== answerBaseline.value,
  busy: () => busy.value,
  snapshot: () => (editorOpen.value ? editorSnapshot() : answerSnapshot()),
})
function beforeUnload(event: BeforeUnloadEvent) {
  if (
    busy.value ||
    (editorOpen.value
      ? editorSnapshot() !== editorBaseline.value
      : !!detail.value && answerSnapshot() !== answerBaseline.value)
  ) {
    event.preventDefault()
    event.returnValue = ''
  }
}
window.addEventListener('beforeunload', beforeUnload)
const timer = window.setInterval(() => {
  currentTime.value = Date.now()
}, 10000)
onBeforeUnmount(() => {
  serial++
  editorSerial++
  unregister()
  window.clearInterval(timer)
  window.removeEventListener('beforeunload', beforeUnload)
})
const game = computed(() => detail.value?.game)
const manager = computed(() => circle.value?.myRole === 'OWNER' || circle.value?.myRole === 'ADMIN')
const due = computed(() => !!game.value && isRevealDue(game.value.revealAt, currentTime.value))
const revealed = computed(() => game.value?.status === 'REVEALED')
const availableMaterials = computed(() =>
  materials.value.filter(
    (item) => item.kind === (kind.value === 'PHOTO_GUESS' ? 'PHOTO' : 'STORY'),
  ),
)
const selectedQuestions = computed(() =>
  selectedMaterialIds.value.flatMap((id) =>
    questions.value[id] ? [{ id, input: questions.value[id]! }] : [],
  ),
)
const editorValid = computed(
  () =>
    selectedQuestions.value.length > 0 &&
    selectedQuestions.value.length <= 20 &&
    selectedQuestions.value.every((item) => item.input.clue.trim() && item.input.answer.trim()),
)
function clearPrivate() {
  circle.value = undefined
  games.value = []
  detail.value = undefined
  cursor.value = null
  editorSerial++
  editorOpen.value = false
  editorLoading.value = false
  editorError.value = ''
  materials.value = []
  questions.value = {}
  selectedMaterialIds.value = []
  answers.value = {}
  storyAnswers.value = {}
  editorBaseline.value = editorSnapshot()
  answerBaseline.value = answerSnapshot()
}
function accessLost(cause: unknown) {
  return isAxiosError(cause) && [401, 403, 404].includes(cause.response?.status ?? 0)
}
function resetDetail(next: MemoryGameDetail) {
  detail.value = next
  photoRevealed.value = {}
  answers.value = {}
  storyAnswers.value = {}
  for (const item of next.items) {
    const key = String(item.id)
    answers.value[key] = next.mySubmission?.answers[item.position] ?? ''
    storyAnswers.value[key] = next.mySubmission?.answers[item.position] ?? ''
  }
  answerBaseline.value = answerSnapshot()
}
async function load(more = false) {
  if (busy.value) return
  if (
    !more &&
    detail.value &&
    answerSnapshot() !== answerBaseline.value &&
    !(await allowEditorNavigation(confirmation.ask))
  )
    return
  const request = ++serial,
    scope = circleId.value
  loading.value = true
  error.value = ''
  notice.value = ''
  retryMore.value = more
  try {
    const [nextCircle, result] = await Promise.all([
      api.circle(scope),
      gameId.value
        ? memoryGames.detail(
            scope,
            gameId.value,
            more ? (detail.value?.nextCursor ?? undefined) : undefined,
          )
        : memoryGames.list(scope, more ? (cursor.value ?? undefined) : undefined),
    ])
    if (request !== serial) return
    circle.value = nextCircle
    if ('game' in result) {
      if (more && detail.value)
        detail.value = {
          ...detail.value,
          submissions: [
            ...new Map(
              [...detail.value.submissions, ...result.submissions].map((item) => [item.id, item]),
            ).values(),
          ],
          nextCursor: result.nextCursor,
        }
      else resetDetail(result)
    } else {
      games.value = more
        ? [...new Map([...games.value, ...result.items].map((item) => [item.id, item])).values()]
        : result.items
      cursor.value = result.nextCursor
    }
  } catch (cause) {
    if (request === serial) {
      if (accessLost(cause)) clearPrivate()
      error.value = errorMessage(cause)
    }
  } finally {
    if (request === serial) loading.value = false
  }
}
watch(
  [circleId, gameId],
  () => {
    clearPrivate()
    busy.value = false
    void load()
  },
  { immediate: true },
)
async function loadEditor() {
  const request = ++editorSerial,
    scope = circleId.value,
    target = gameId.value,
    before = editorSnapshot()
  editorLoading.value = true
  editorError.value = ''
  try {
    const [next, existing] = await Promise.all([
      memoryGames.materials(scope),
      editing.value && target ? memoryGames.editing(scope, target) : undefined,
    ])
    if (request !== editorSerial || scope !== circleId.value || !editorOpen.value) return
    materials.value = next
    if (existing) {
      selectedMaterialIds.value = []
      questions.value = {}
      for (const item of existing.items) {
        const id =
          existing.game.kind === 'PHOTO_GUESS'
            ? 'photo:' + item.media?.id
            : 'story:' + item.sourcePostId
        selectedMaterialIds.value.push(id)
        questions.value[id] = {
          sourcePostId: item.sourcePostId,
          mediaId: item.media?.id,
          clue: item.clue,
          target: item.target ?? undefined,
          answer: item.answer ?? '',
          story: item.story ?? '',
          previewPercent: item.previewPercent,
        }
      }
    }
    if (before === editorBaseline.value) editorBaseline.value = editorSnapshot()
  } catch (cause) {
    if (request !== editorSerial) return
    if (accessLost(cause)) {
      clearPrivate()
      error.value = errorMessage(cause)
    } else editorError.value = errorMessage(cause)
  } finally {
    if (request === editorSerial) editorLoading.value = false
  }
}
function openEditor(edit = false) {
  if (busy.value || loading.value) return
  editing.value = edit
  kind.value = edit ? (game.value?.kind ?? 'PHOTO_GUESS') : 'PHOTO_GUESS'
  title.value = edit ? (game.value?.title ?? '') : ''
  prompt.value = edit ? (game.value?.prompt ?? '') : ''
  revealAt.value = edit
    ? localDateTime(game.value?.revealAt ?? '')
    : localDateTime(new Date(Date.now() + 86400000).toISOString())
  selectedMaterialIds.value = []
  questions.value = {}
  materials.value = []
  editorOpen.value = true
  editorBaseline.value = editorSnapshot()
  void loadEditor()
}
function toggleMaterial(id: string) {
  if (busy.value || editorLoading.value) return
  if (selectedMaterialIds.value.includes(id)) {
    selectedMaterialIds.value = selectedMaterialIds.value.filter((value) => value !== id)
    return
  }
  if (selectedMaterialIds.value.length >= 20) {
    editorError.value = '每局最多选择 20 道题。'
    return
  }
  const material = availableMaterials.value.find((item) => item.id === id)
  if (!material) return
  questions.value[id] ??= { ...materialToInput(material), previewPercent: 28 }
  selectedMaterialIds.value.push(id)
}
watch(kind, () => {
  selectedMaterialIds.value = []
})
async function closeEditor() {
  if (busy.value) return
  const request = editorSerial,
    snapshot = editorSnapshot()
  if (
    snapshot !== editorBaseline.value &&
    !(await confirmation.ask({
      title: '放弃这次题目修改？',
      message: '还没有保存的标题、线索和标准答案会丢失。',
      confirmLabel: '放弃修改',
      cancelLabel: '继续编辑',
      tone: 'danger',
    }))
  )
    return
  if (busy.value || request !== editorSerial || snapshot !== editorSnapshot()) return
  editorSerial++
  editorOpen.value = false
  editorLoading.value = false
}
function editorInput(): MemoryGameInput {
  return {
    title: title.value.trim(),
    prompt: prompt.value.trim(),
    kind: kind.value,
    revealAt: isoDateTime(revealAt.value),
    items: selectedQuestions.value.map((item) => ({
      ...item.input,
      clue: item.input.clue.trim(),
      answer: item.input.answer.trim(),
    })),
  }
}
async function saveGame() {
  if (
    busy.value ||
    editorLoading.value ||
    !editorValid.value ||
    !title.value.trim() ||
    !prompt.value.trim()
  )
    return
  const request = serial,
    scope = circleId.value
  busy.value = true
  editorError.value = ''
  try {
    const input = editorInput()
    const next =
      editing.value && game.value
        ? await memoryGames.edit(scope, game.value.id, game.value.revision, input)
        : await memoryGames.create(scope, input)
    if (request !== serial) return
    editorBaseline.value = editorSnapshot()
    editorOpen.value = false
    resetDetail(next)
    busy.value = false
    await router.push('/circles/' + scope + '/memory-games/' + next.game.id)
  } catch (cause) {
    if (request === serial) {
      if (accessLost(cause)) {
        clearPrivate()
        error.value = errorMessage(cause)
      } else editorError.value = errorMessage(cause)
    }
  } finally {
    if (request === serial) busy.value = false
  }
}
function revealPhoto(item: MemoryGameItem) {
  photoRevealed.value[String(item.id)] = true
}
async function submit() {
  if (busy.value || !game.value || !game.value.canSubmit || revealed.value) return
  const request = serial
  busy.value = true
  error.value = ''
  try {
    const next = await memoryGames.submit(
      circleId.value,
      game.value.id,
      detail.value?.mySubmission?.revision ?? 0,
      submissionAnswers(
        detail.value?.items ?? [],
        game.value.kind === 'PHOTO_GUESS' ? answers.value : storyAnswers.value,
      ),
    )
    if (request !== serial) return
    resetDetail(next)
    notice.value = '你的答案已保存，揭晓前仍可以修改。'
  } catch (cause) {
    if (request === serial) {
      if (accessLost(cause)) clearPrivate()
      error.value = errorMessage(cause)
    }
  } finally {
    if (request === serial) busy.value = false
  }
}
async function reveal() {
  if (busy.value || !game.value || !game.value.canReveal || !due.value) return
  const request = serial
  busy.value = true
  error.value = ''
  try {
    const next = await memoryGames.reveal(circleId.value, game.value.id, game.value.revision)
    if (request !== serial) return
    resetDetail(next)
    notice.value = '答案已揭晓，故事也一起展开了。'
  } catch (cause) {
    if (request === serial) {
      if (accessLost(cause)) clearPrivate()
      error.value = errorMessage(cause)
    }
  } finally {
    if (request === serial) busy.value = false
  }
}
</script>

<template>
  <div class="memory-games-page space-y-5">
    <RouterLink
      :to="gameId ? '/circles/' + circleId + '/memory-games' : '/circles/' + circleId"
      class="text-link"
      ><ArrowLeft :size="13" />{{ gameId ? '返回回忆小游戏' : '回到圈子' }}</RouterLink
    >
    <PageHeader :eyebrow="(circle?.name || '圈内') + ' · 让熟悉的故事再玩一次'" :title="game?.title || '回忆小游戏'" description="从一张照片、一段故事开始，看看我们还记得多少。">
      <template #actions>
        <button class="button button-small" :disabled="loading || busy" @click="load()">刷新</button
        ><button
          v-if="!gameId && manager && circle?.status === 'ACTIVE'"
          class="button button-primary button-small"
          :disabled="busy"
          @click="openEditor()"
        >
          <Plus :size="14" />发起小游戏</button
        ><button
          v-if="game?.canEdit"
          class="button button-small"
          :disabled="busy"
          @click="openEditor(true)"
        >
          编辑
        </button>
      </template>
    </PageHeader>
    <p v-if="error" class="error-text" role="alert">
      {{ error
      }}<button
        type="button"
        class="button ml-2"
        :disabled="loading || busy"
        @click="load(retryMore)"
      >
        重新加载
      </button>
    </p>
    <p v-if="notice" class="text-sm text-[var(--theme-ink)]" role="status">{{ notice }}</p>
    <template v-if="!gameId"
      ><section class="memory-games-intro paper-panel p-5">
        <div class="flex items-start gap-3">
          <span class="memory-game-chip"><Camera :size="13" />猜照片</span
          ><span class="memory-game-chip"><Link2 :size="13" />故事配对</span>
        </div>
        <p class="mt-3 text-sm leading-7 text-[var(--theme-ink)]">
          出题人从圈内已有照片和故事里挑选素材，先让朋友猜一猜；到了揭晓时间，正确答案和照片背后的故事一起出现。
        </p>
      </section>
      <div :aria-busy="loading" role="status" v-if="loading && !games.length" class="loading">
        <LoaderCircle :size="18" class="spinner" />正在翻看小游戏…
      </div>
      <RouterLink
        v-for="item in games"
        :key="item.id"
        :to="'/circles/' + circleId + '/memory-games/' + item.id"
        class="block"
        ><MemoryGameCard :game="item"
      /></RouterLink>
      <p
        v-if="!loading && !error && !games.length"
        class="paper-panel p-8 text-center text-sm text-[var(--theme-ink)]"
      >
        还没有小游戏，发起一个让朋友猜猜看。
      </p>
      <button v-if="cursor !== null" class="button w-full" :disabled="loading" @click="load(true)">
        再看一些
      </button></template
    >
    <template v-else-if="detail && game"
      ><section class="paper-panel p-5 space-y-3">
        <div class="flex flex-wrap items-center gap-2 text-xs text-[var(--theme-ink)]">
          <span class="memory-game-chip">{{
            game.kind === 'PHOTO_GUESS' ? '猜照片' : '故事配对'
          }}</span
          ><span>{{ statusText(game) }}</span
          ><span>·</span
          ><span><Clock3 :size="13" class="inline" /> {{ gameDateText(game.revealAt) }}揭晓</span>
        </div>
        <p class="post-text">{{ game.prompt }}</p>
        <p v-if="!due && !revealed" class="memory-game-muted">
          先凭记忆写下答案，到了揭晓时间再回来看看。
        </p>
        <p v-if="due && !revealed" class="memory-game-muted">
          揭晓时间到了，出题人可以现在打开答案。
        </p>
        <button
          v-if="game.canReveal && due && !revealed"
          class="button button-primary button-small"
          :disabled="busy"
          @click="reveal"
        >
          <Eye :size="14" />揭晓答案
        </button>
      </section>
      <section v-if="game.kind === 'PHOTO_GUESS'" class="paper-panel p-5 space-y-4">
        <h2 class="text-base text-[var(--theme-ink)]">猜猜这张照片</h2>
        <div class="memory-game-photo-grid">
          <article v-for="item in detail.items" :key="item.id" class="memory-game-photo">
            <div class="memory-game-photo__stage">
              <img
                v-if="item.media?.url"
                class="memory-game-photo__image"
                :src="item.media.url"
                alt="圈内回忆照片"
                :style="{
                  clipPath:
                    'inset(0 0 ' +
                    (100 -
                      revealPercent(item, revealed || photoRevealed[String(item.id)] === true)) +
                    '% 0)',
                }"
              />
              <div
                v-if="!revealed && !photoRevealed[String(item.id)]"
                class="memory-game-photo__mask"
              >
                局部揭晓
              </div>
            </div>
            <div class="memory-game-photo__caption">
              <label class="field"
                ><span class="field-label">{{
                  item.clue || item.target || '你猜：时间、地点或人物？'
                }}</span
                ><input
                  v-model="answers[String(item.id)]"
                  class="input"
                  :disabled="busy || loading || revealed || !game.canSubmit"
                  maxlength="500"
                  placeholder="写下你的答案" /></label
              ><button
                v-if="!revealed && !photoRevealed[String(item.id)]"
                class="button button-small mt-2"
                type="button"
                @click="revealPhoto(item)"
              >
                再揭晓一点
              </button>
              <p v-if="revealed" class="memory-game-result__answer mt-2">
                正确答案：{{ item.answer }}
              </p>
            </div>
          </article>
        </div>
      </section>
      <section v-else class="paper-panel p-5 space-y-3">
        <h2 class="text-base text-[var(--theme-ink)]">把故事和它的主人公配起来</h2>
        <div v-for="item in detail.items" :key="item.id" class="memory-game-story-row">
          <div>
            <strong class="block text-sm text-[var(--theme-ink)]">{{ item.clue || '这段故事' }}</strong
            ><span class="memory-game-muted">{{
              item.story || '你觉得它属于谁，或发生在哪件事里？'
            }}</span>
          </div>
          <input
            v-model="storyAnswers[String(item.id)]"
            class="input"
            :disabled="busy || loading || revealed || !game.canSubmit"
            maxlength="500"
            :aria-label="item.clue || '写下对应的人或事件'"
            placeholder="写下对应的人或事件"
          />
          <p v-if="revealed" class="memory-game-result__answer">正确答案：{{ item.answer }}</p>
        </div>
      </section>
      <section v-if="game.canSubmit && !revealed" class="paper-panel p-5 space-y-3">
        <p class="memory-game-muted">
          只有你提交的答案会被保存；出题人主动选择的素材才会出现在本局里。
        </p>
        <button class="button button-primary" :disabled="busy" @click="submit">
          <Send :size="14" />保存我的答案
        </button>
      </section>
      <section v-if="revealed" class="memory-game-result paper-panel p-5 space-y-3">
        <h2 class="text-base text-[#805a3e]">答案揭晓</h2>
        <p v-if="detail.mySubmission?.score != null" class="memory-game-result__answer">
          你答对了 {{ detail.mySubmission.score }} / {{ game.itemCount }} 题
        </p>
        <div v-for="item in detail.items" :key="item.id">
          <p class="memory-game-result__answer">{{ item.clue }}：{{ item.answer }}</p>
          <p v-if="item.story" class="post-text">{{ item.story }}</p>
        </div>
      </section></template
    >
    <div :aria-busy="loading" role="status" v-if="loading && gameId && !detail" class="loading">
      <LoaderCircle :size="18" class="spinner" />正在翻开小游戏…
    </div>
  </div>
  <BaseModal
    class="memory-game-editor"
    :open="editorOpen"
    :title="editing ? '编辑回忆小游戏' : '发起回忆小游戏'"
    :busy="busy"
    wide
    @close="closeEditor"
  >
    <form :aria-busy="busy || editorLoading" @submit.prevent="saveGame">
      <p v-if="editorError" class="error-text mb-3" role="alert">
        {{ editorError
        }}<button
          v-if="!materials.length"
          type="button"
          class="button ml-2"
          :disabled="editorLoading || busy"
          @click="loadEditor"
        >
          重试加载素材
        </button>
      </p>
      <p v-if="editorLoading" role="status" aria-busy="true">正在读取题目与素材…</p>
      <fieldset :disabled="busy || editorLoading" class="space-y-4 min-w-0">
        <label class="field"
          ><span class="field-label">小游戏标题</span
          ><input
            v-model="title"
            class="input"
            required
            maxlength="100"
            placeholder="比如：这是哪一次出发？"
        /></label>
        <label class="field"
          ><span class="field-label">给朋友的提示</span
          ><textarea
            v-model="prompt"
            required
            maxlength="2000"
            rows="3"
            placeholder="让大家知道要猜什么…"
          />
        </label>
        <label class="field"
          ><span class="field-label">玩法</span
          ><AppSelect v-model="kind" class="input" :disabled="busy || editorLoading"
            ><option value="PHOTO_GUESS">猜照片：时间、地点或人物</option>
            <option value="STORY_MATCH">故事配对：人物、事件或一句话</option></AppSelect
          ></label
        >
        <label class="field"
          ><span class="field-label">揭晓时间</span
          ><input v-model="revealAt" class="input" required type="datetime-local"
        /></label>
        <div>
          <div class="flex items-center justify-between gap-3">
            <span class="field-label">选择获准展示的素材</span
            ><span class="memory-game-muted">已选 {{ selectedMaterialIds.length }} / 20 个</span>
          </div>
          <p class="memory-game-muted mt-1">
            参与者只能看到这里选中的内容。正确答案和背后的故事在揭晓前仅供出题人编辑。
          </p>
          <div class="memory-game-materials mt-3">
            <button
              v-for="material in availableMaterials"
              :key="material.id"
              type="button"
              class="memory-game-material text-left"
              :class="{ 'is-selected': selectedMaterialIds.includes(material.id) }"
              :aria-pressed="selectedMaterialIds.includes(material.id)"
              @click="toggleMaterial(material.id)"
            >
              <img v-if="material.media?.url" :src="material.media.url" alt="" /><span
                class="memory-game-material__body"
                ><strong class="memory-game-material__title">{{ material.title }}</strong
                ><span class="memory-game-material__summary">{{ material.summary }}</span
                ><span class="memory-game-muted">{{ material.authorName }}</span></span
              ><Check
                v-if="selectedMaterialIds.includes(material.id)"
                :size="17"
                aria-label="已选择"
              />
            </button>
            <p
              v-if="!editorLoading && !editorError && !availableMaterials.length"
              class="memory-game-muted"
            >
              暂时没有可选择的{{ kind === 'PHOTO_GUESS' ? '照片' : '故事' }}素材。
            </p>
          </div>
        </div>
        <section
          v-for="(question, index) in selectedQuestions"
          :key="question.id"
          class="paper-panel p-4 space-y-3 min-w-0"
        >
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-sm">第 {{ index + 1 }} 题</h2>
            <button
              type="button"
              class="button button-small"
              :aria-label="'移除第 ' + (index + 1) + ' 题'"
              @click="selectedMaterialIds = selectedMaterialIds.filter((id) => id !== question.id)"
            >
              移除
            </button>
          </div>
          <label class="field"
            ><span class="field-label">题目线索</span
            ><textarea
              v-model="question.input.clue"
              class="input"
              required
              maxlength="500"
              rows="2"
            />
          </label>
          <label class="field"
            ><span class="field-label">正确答案</span
            ><input
              v-model="question.input.answer"
              class="input"
              required
              maxlength="500"
              placeholder="例如：小林、海边或 2020 年夏天"
          /></label>
          <label class="field"
            ><span class="field-label">揭晓后的故事</span
            ><textarea v-model="question.input.story" class="input" maxlength="2000" rows="3" />
          </label>
          <label v-if="kind === 'PHOTO_GUESS'" class="field"
            ><span class="field-label">最初展示照片比例（%）</span
            ><input
              v-model.number="question.input.previewPercent"
              class="input"
              type="number"
              min="8"
              max="96"
              required
          /></label>
        </section>
        <div class="flex justify-end gap-2">
          <button type="button" class="button" @click="closeEditor">取消</button
          ><button
            type="submit"
            class="button button-primary"
            :disabled="busy || editorLoading || !editorValid || !title.trim() || !prompt.trim()"
          >
            <Check :size="14" />{{ editing ? '保存修改' : '创建小游戏' }}
          </button>
        </div>
      </fieldset>
    </form>
  </BaseModal>
</template>
