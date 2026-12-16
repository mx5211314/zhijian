<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  onBeforeRouteLeave,
  onBeforeRouteUpdate,
  RouterLink,
  useRoute,
  useRouter,
} from 'vue-router'
import { ArrowLeft, Check, LoaderCircle, Plus, RefreshCw, Send, UsersRound } from '@lucide/vue'
import { isAxiosError } from 'axios'
import { api, errorMessage } from '../lib/api'
import { useConfirmationStore } from '../stores/confirmation'
import { useSpaceStore } from '../stores/space'
import type { DraftCollaboration } from '../types'
const route = useRoute()
const id = computed(() => Number(route.params.id))
const router = useRouter(),
  confirmation = useConfirmationStore(),
  space = useSpaceStore()
const data = ref<DraftCollaboration>()
const loading = ref(true)
const busy = ref(false)
const error = ref('')
const accessDenied = ref(false)
const sectionTitle = ref('')
const note = ref<Record<number, string>>({})
const suggestionText = ref<Record<number, string>>({})
const savedBody = ref<Record<number, string>>({})
const baseBody = ref<Record<number, string>>({})
const baseRevision = ref<Record<number, number>>({})
const notice = ref('')
const dirty = computed(
  () =>
    Object.keys(savedBody.value).some((key) => savedBody.value[+key] !== baseBody.value[+key]) ||
    Object.values(suggestionText.value).some((text) => text.trim()) ||
    Object.values(note.value).some((text) => text.trim()) ||
    !!sectionTitle.value.trim(),
)
const canManage = computed(() => data.value?.author.id === currentUserId.value)
const currentUserId = ref<number>()
let requestSerial = 0,
  published = false
function apply(item: DraftCollaboration, savedSection?: number) {
  data.value = item
  for (const section of item.sections) {
    if (
      section.id === savedSection ||
      savedBody.value[section.id] === undefined ||
      savedBody.value[section.id] === baseBody.value[section.id]
    ) {
      savedBody.value[section.id] = section.body
      baseBody.value[section.id] = section.body
      baseRevision.value[section.id] = section.revision
    }
  }
}
function showError(cause: unknown) {
  error.value = errorMessage(cause)
  accessDenied.value = isAxiosError(cause) && [401, 403, 404].includes(cause.response?.status ?? 0)
  if (accessDenied.value) {
    data.value = undefined
    savedBody.value = {}
    baseBody.value = {}
    baseRevision.value = {}
    suggestionText.value = {}
    note.value = {}
    sectionTitle.value = ''
  }
}
async function load() {
  const serial = ++requestSerial
  loading.value = true
  error.value = ''
  accessDenied.value = false
  try {
    const [item, me] = await Promise.all([api.draftCollaboration(id.value), api.me()])
    if (serial !== requestSerial) return
    apply(item)
    currentUserId.value = me.id
    return true
  } catch (e) {
    if (serial === requestSerial) showError(e)
  } finally {
    if (serial === requestSerial) loading.value = false
  }
}
async function run(
  action: () => Promise<DraftCollaboration>,
  savedSection?: number,
  after?: () => void,
) {
  if (busy.value || loading.value) return
  const request = requestSerial
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    const result = await action()
    if (request !== requestSerial) return
    apply(result, savedSection)
    after?.()
  } catch (e) {
    if (request === requestSerial) showError(e)
  } finally {
    if (request === requestSerial) busy.value = false
  }
}
async function addSection() {
  const title = sectionTitle.value.trim()
  if (!title) return
  await run(
    () => api.addCollaborationSection(id.value, title),
    undefined,
    () => {
      sectionTitle.value = ''
    },
  )
}
function save(sectionId: number) {
  return run(
    () =>
      api.saveCollaborationSection(
        id.value,
        sectionId,
        baseRevision.value[sectionId]!,
        savedBody.value[sectionId] ?? '',
      ),
    sectionId,
    () => {
      notice.value = '分段已保存。'
    },
  )
}
function suggest(sectionId: number) {
  const text = suggestionText.value[sectionId]?.trim()
  if (!text) return
  return run(
    () => api.suggestCollaborationSection(id.value, sectionId, text, note.value[sectionId] ?? ''),
    undefined,
    () => {
      delete suggestionText.value[sectionId]
      delete note.value[sectionId]
      notice.value = '建议已提交，等待作者审阅。'
    },
  )
}
async function useLatest(sectionId: number) {
  if (
    !(await confirmation.ask({
      title: '使用服务器最新正文？',
      message: '这会替换这一段尚未保存的文字，请先复制需要保留的内容。',
      confirmLabel: '使用最新版',
    }))
  )
    return
  if (!(await load())) return
  const latest = data.value?.sections.find((section) => section.id === sectionId)
  if (latest) {
    savedBody.value[sectionId] = latest.body
    baseBody.value[sectionId] = latest.body
    baseRevision.value[sectionId] = latest.revision
  }
}
async function publish() {
  if (busy.value || loading.value || !data.value?.canPublish) return
  if (dirty.value) {
    error.value = '还有未保存的内容，请先保存或处理后再发布。'
    return
  }
  const reviewed = data.value
  if (
    !(await confirmation.ask({
      title: '发布这份共同回忆？',
      message:
        '将按下方预览发布到「' + reviewed.circleName + '」，圈内成员可见。请确认正文和原稿照片。',
      confirmLabel: '确认发布',
    }))
  )
    return
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const post = await api.publishDraftCollaboration(
      id.value,
      reviewed.draftRevision,
      reviewed.previewRevision,
    )
    published = true
    space.message('共同回忆已发布。')
    await router.push('/circles/' + post.circleId)
  } catch (e) {
    showError(e)
  } finally {
    busy.value = false
  }
}
async function mayLeave() {
  if (published) return true
  if (busy.value) return false
  return (
    !dirty.value ||
    confirmation.ask({
      title: '离开协作写作？',
      message: '当前仍有尚未保存的文字，离开会丢失这些本机修改。',
      confirmLabel: '离开',
      cancelLabel: '继续写',
    })
  )
}
function beforeUnload(event: BeforeUnloadEvent) {
  if (dirty.value && !published) {
    event.preventDefault()
    event.returnValue = ''
  }
}
onBeforeRouteLeave(mayLeave)
onBeforeRouteUpdate((to) => to.params.id === route.params.id || mayLeave())
watch(id, () => {
  data.value = undefined
  savedBody.value = {}
  baseBody.value = {}
  baseRevision.value = {}
  suggestionText.value = {}
  note.value = {}
  sectionTitle.value = ''
  published = false
  void load()
})
onMounted(() => {
  window.addEventListener('beforeunload', beforeUnload)
  void load()
})
onBeforeUnmount(() => {
  requestSerial++
  window.removeEventListener('beforeunload', beforeUnload)
})
</script>
<template>
  <section class="gallery-collaboration-detail">
  <RouterLink to="/draft-collaborations" class="text-link mb-5"
    ><ArrowLeft :size="13" />返回协作列表</RouterLink
  >
  <button class="button button-small ml-3 mb-5" :disabled="busy || loading" @click="load">
    <RefreshCw :size="13" />刷新协作内容
  </button>
  <p v-if="notice" role="status" class="field-hint mb-4">{{ notice }}</p>
  <div :aria-busy="loading" role="status" v-if="loading && !data" class="loading">
    <LoaderCircle :size="18" class="spinner" />正在打开协作空间…
  </div>
  <fieldset v-if="data" :disabled="busy || loading" class="min-w-0">
    <header class="paper-panel p-5 mb-5">
      <div class="section-kicker">共同回忆 · 一起写</div>
      <h1 class="page-title mt-2">{{ data.draftTitle || '未命名共同回忆' }}</h1>
      <p class="page-description mt-2">
        {{ data.circleName }} · 作者：{{ data.author.displayName }} ·
        {{ data.collaborators.length }} 位参与者 · 原稿照片 {{ data.imageCount }} 张
      </p>
      <div class="flex flex-wrap gap-2 mt-3">
        <span
          v-for="person in data.collaborators"
          :key="person.id"
          class="inline-flex items-center gap-1 rounded-full bg-[var(--theme-surface-soft)] px-3 py-1 text-xs text-[var(--theme-ink)]"
          ><UsersRound :size="12" />{{ person.displayName
          }}{{ person.id === data.author.id ? '（作者）' : '' }}</span
        >
      </div>
      <p class="field-hint mt-3">
        仅作者能决定是否采纳建议并发布。参与者须仍为当前圈子成员，且未与作者相互屏蔽。
      </p>
    </header>
    <p v-if="error" role="alert" class="error-text mb-4">
      {{ error }}<button class="button button-small ml-2" @click="load">重新加载</button>
    </p>
    <section v-if="canManage" class="paper-panel p-4 mb-5">
      <label class="field-label block" for="new-section">新增故事分段</label>
      <div class="flex gap-2 mt-2">
        <input
          id="new-section"
          v-model="sectionTitle"
          class="input min-w-0 flex-1"
          maxlength="100"
          placeholder="例如：出发路上"
        /><button
          class="button button-primary"
          :disabled="busy || !sectionTitle.trim() || data.sections.length >= 50"
          @click="addSection"
        >
          <Plus :size="14" />添加
        </button>
      </div>
    </section>
    <p v-if="!data.sections.length" class="field-hint mb-5">
      {{
        canManage ? '先创建故事分段，圈友就能认领并补充。' : '作者还没有创建分段，请稍后刷新查看。'
      }}
    </p>
    <section
      v-for="section in data.sections"
      :key="section.id"
      :data-section-id="section.id"
      class="paper-panel p-5 mb-4"
    >
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 class="text-[17px] font-medium text-[var(--theme-ink)]">{{ section.title }}</h2>
          <p class="field-hint mt-1">
            {{
              section.status === 'OPEN'
                ? '待认领'
                : section.status === 'CLAIMED'
                  ? '由 ' + (section.claimantName || '圈友') + ' 撰写中'
                  : '已完成'
            }}
            · 修订 {{ section.revision }}
          </p>
        </div>
        <button
          v-if="!canManage && !section.claimantId && section.status === 'OPEN'"
          class="button button-small"
          :disabled="busy"
          @click="run(() => api.claimCollaborationSection(id, section.id))"
        >
          认领这一段
        </button>
      </div>
      <label class="field-label block mt-4" :for="'section-' + section.id">分段正文</label
      ><textarea
        :id="'section-' + section.id"
        v-model="savedBody[section.id]"
        class="input mt-2 w-full min-h-32"
        maxlength="10000"
        :readonly="!canManage && section.claimantId !== currentUserId"
        placeholder="写下这一段共同回忆…"
      />
      <p v-if="baseRevision[section.id] !== section.revision" class="field-hint mt-2">
        服务器上的这一段已更新，本机文字已保留，请先复制需要保留的内容，再使用最新版。
      </p>
      <div
        v-if="canManage || section.claimantId === currentUserId"
        class="flex justify-end gap-2 mt-3"
      >
        <button class="button button-small" :disabled="busy" @click="useLatest(section.id)">
          <RefreshCw :size="13" />使用最新版</button
        ><button
          class="button button-small"
          :disabled="busy || savedBody[section.id] === baseBody[section.id]"
          @click="save(section.id)"
        >
          保存分段
        </button>
      </div>
      <div v-if="!canManage" class="border-t border-[var(--theme-line)] mt-4 pt-4">
        <label class="field-label block" :for="'suggest-' + section.id"
          >也可以提交修改建议（不会覆盖正文）</label
        ><textarea
          :id="'suggest-' + section.id"
          v-model="suggestionText[section.id]"
          class="input mt-2 w-full min-h-24"
          maxlength="10000"
          placeholder="写下你建议替换成的内容…"
        />
        <label class="field-label block mt-2" :for="'suggestion-note-' + section.id"
          >建议说明（可选）</label
        >
        <input
          :id="'suggestion-note-' + section.id"
          v-model="note[section.id]"
          class="input mt-2 w-full"
          maxlength="500"
          placeholder="可选：补充说明"
        /><button
          class="button button-small mt-2"
          :disabled="busy || !suggestionText[section.id]?.trim()"
          @click="suggest(section.id)"
        >
          <Send :size="13" />提交建议
        </button>
      </div>
    </section>
    <section class="paper-panel p-5 mb-5">
      <h2 class="text-[17px] font-medium text-[var(--theme-ink)]">作者审阅建议</h2>
      <p class="field-hint mt-1">{{ data.pendingSuggestionCount }} 条待处理</p>
      <div
        v-for="suggestion in data.suggestions"
        :key="suggestion.id"
        class="border-t border-[var(--theme-line)] mt-3 pt-3"
      >
        <p class="field-hint">
          {{ data.sections.find((section) => section.id === suggestion.sectionId)?.title }} ·
          {{ suggestion.author?.displayName || '当前无权查看的圈友' }} ·
          {{
            suggestion.status === 'PENDING'
              ? '待处理'
              : suggestion.status === 'ACCEPTED'
                ? '已采纳'
                : '已驳回'
          }}
        </p>
        <p class="post-text mt-2 whitespace-pre-wrap">{{ suggestion.proposedBody }}</p>
        <p v-if="suggestion.note" class="field-hint mt-2">说明：{{ suggestion.note }}</p>
        <div
          v-if="canManage && suggestion.status === 'PENDING'"
          class="flex justify-end gap-2 mt-3"
        >
          <button
            class="button button-small"
            :disabled="busy"
            @click="
              run(() =>
                api.decideCollaborationSuggestion(id, suggestion.id, suggestion.revision, false),
              )
            "
          >
            暂不采纳</button
          ><button
            class="button button-primary button-small"
            :disabled="busy"
            @click="
              run(() =>
                api.decideCollaborationSuggestion(id, suggestion.id, suggestion.revision, true),
              )
            "
          >
            <Check :size="13" />采纳建议
          </button>
        </div>
      </div>
      <p v-if="!data.suggestions.length" class="field-hint mt-3">还没有修改建议。</p>
    </section>
    <section v-if="canManage" class="paper-panel p-5" data-publish-preview>
      <h2 class="text-[17px] font-medium text-[var(--theme-ink)]">发布预览</h2>
      <p class="field-hint mt-1">
        {{ data.circleName }} · {{ data.imageCount }} 张原稿照片 ·
        {{ data.sections.filter((s) => s.status === 'COMPLETED').length }}/{{
          data.sections.length
        }}
        段已完成 · {{ data.previewBody.length }}/10000 字符
      </p>
      <p class="post-text mt-4 whitespace-pre-wrap">
        {{ data.previewBody || '完成分段后，内容会显示在这里。' }}
      </p>
      <button
        class="button button-primary mt-4"
        :disabled="busy || loading || dirty || !data.canPublish"
        @click="publish"
      >
        发布到圈子
      </button>
      <p v-if="dirty" class="field-hint mt-2">还有未保存的内容，请先保存再发布。</p>
      <p v-else-if="!data.canPublish" class="field-hint mt-2">
        请填写原稿标题、完成全部分段并处理待审建议；合成正文最多 10000 字符。
      </p>
    </section>
  </fieldset>
  <p v-else-if="error" role="alert" class="error-text">
    {{ error }}
    <span v-if="accessDenied" class="block mt-2">请确认你仍是圈子成员并在协作邀请名单中。</span>
    <button type="button" class="button mt-3" :disabled="busy || loading" @click="load">
      重新加载协作内容
    </button>
  </p>
  </section>
</template>
