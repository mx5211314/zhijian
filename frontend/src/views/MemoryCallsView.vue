<script setup lang="ts">
import AppSelect from '../components/AppSelect.vue'
import ResponsiveImage from '../components/ResponsiveImage.vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft, LoaderCircle, LockKeyhole, Plus, Send, Trash2 } from '@lucide/vue'
import { api, errorMessage } from '../lib/api'
import {
  deadlineInput,
  deadlineIso,
  memoryCalls,
  type MemoryCall,
  type MemoryCallDetail,
  type RevealMode,
} from '../lib/memory-calls'
import { useSpaceStore } from '../stores/space'
import type { Circle, Media } from '../types'
import BaseModal from '../components/BaseModal.vue'
import Avatar from '../components/Avatar.vue'
import PageHeader from '../components/PageHeader.vue'

const route = useRoute(),
  router = useRouter(),
  space = useSpaceStore()
const circleId = computed(() => Number(route.params.id))
const callId = computed(() => Number(route.params.callId) || undefined)
const circle = ref<Circle>(),
  items = ref<MemoryCall[]>([]),
  listCursor = ref<number | null>(null)
const detail = ref<MemoryCallDetail>(),
  loading = ref(false),
  busy = ref(false),
  error = ref(''),
  notice = ref('')
const formOpen = ref(false),
  editing = ref(false),
  title = ref(''),
  prompt = ref(''),
  deadline = ref(''),
  mode = ref<RevealMode>('SEALED')
const answer = ref(''),
  answerRevision = ref(0),
  images = ref<Media[]>([]),
  selected = ref<number[]>([]),
  preview = ref(false),
  confirmed = ref(false),
  closing = ref(false)
const currentTime = ref(Date.now())
let serial = 0,
  alive = true
const timer = setInterval(() => {
  currentTime.value = Date.now()
}, 10000)
onBeforeUnmount(() => {
  alive = false
  serial++
  clearInterval(timer)
})
const manager = computed(() => circle.value?.myRole === 'OWNER' || circle.value?.myRole === 'ADMIN')
const active = computed(() => circle.value?.status === 'ACTIVE')
const call = computed(() => detail.value?.call)
const expired = computed(
  () => !!call.value && new Date(call.value.deadline).getTime() <= currentTime.value,
)
const canSubmit = computed(() => call.value?.canSubmit && !expired.value)
const chosen = computed(
  () => detail.value?.submissions.filter((s) => selected.value.includes(s.id)) ?? [],
)
const statusText = (item: MemoryCall) =>
  item.status === 'REVEALED'
    ? '已整理成共同记录'
    : item.status === 'CLOSED' || new Date(item.deadline).getTime() <= currentTime.value
      ? '已结束，等待整理'
      : '正在征集'
const dateText = (value: string) =>
  new Date(value).toLocaleString('zh-CN', {
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

function accept(next: MemoryCallDetail) {
  detail.value = next
  answer.value = next.mySubmission?.body ?? ''
  answerRevision.value = next.mySubmission?.revision ?? 0
  images.value = [...(next.mySubmission?.images ?? [])]
  selected.value = []
  preview.value = false
  confirmed.value = false
  closing.value = false
  currentTime.value = Date.now()
}
function openPreview() {
  preview.value = true
  confirmed.value = false
}
function closePreview() {
  preview.value = false
  confirmed.value = false
}
async function load(more = false) {
  const request = ++serial,
    scope = circleId.value,
    id = callId.value
  loading.value = true
  error.value = ''
  notice.value = ''
  if (!more) {
    detail.value = undefined
    items.value = []
    listCursor.value = null
    answer.value = ''
    images.value = []
    selected.value = []
    answerRevision.value = 0
  }
  try {
    const [nextCircle, data] = await Promise.all([
      api.circle(scope),
      id
        ? memoryCalls.detail(scope, id, more ? (detail.value?.nextCursor ?? undefined) : undefined)
        : memoryCalls.list(scope, more ? (listCursor.value ?? undefined) : undefined),
    ])
    if (!alive || request !== serial) return
    circle.value = nextCircle
    if ('call' in data) {
      if (more && detail.value)
        detail.value = { ...data, submissions: [...detail.value.submissions, ...data.submissions] }
      else accept(data)
    } else {
      items.value = more ? [...items.value, ...data.items] : data.items
      listCursor.value = data.nextCursor
    }
  } catch (cause) {
    if (request === serial) error.value = errorMessage(cause)
  } finally {
    if (request === serial) loading.value = false
  }
}
watch(
  [circleId, callId],
  () => {
    formOpen.value = false
    preview.value = false
    closing.value = false
    void load()
  },
  { immediate: true },
)

function openForm(edit = false) {
  editing.value = edit
  title.value = edit ? (call.value?.title ?? '') : ''
  prompt.value = edit ? (call.value?.prompt ?? '') : ''
  deadline.value = deadlineInput(
    edit ? (call.value?.deadline ?? '') : new Date(Date.now() + 7 * 86400000).toISOString(),
  )
  mode.value = edit ? (call.value?.revealMode ?? 'SEALED') : 'SEALED'
  formOpen.value = true
  error.value = ''
}
async function saveCall() {
  if (busy.value) return
  const scope = circleId.value,
    id = callId.value,
    request = serial
  busy.value = true
  error.value = ''
  try {
    const input = {
      title: title.value,
      prompt: prompt.value,
      deadline: deadlineIso(deadline.value),
      revealMode: mode.value,
    }
    const next =
      editing.value && id && call.value
        ? await memoryCalls.edit(scope, id, { ...input, revision: call.value.revision })
        : await memoryCalls.create(scope, input)
    if (!alive || request !== serial) return
    formOpen.value = false
    accept(next)
    await router.push('/circles/' + scope + '/memory-calls/' + next.call.id)
  } catch (cause) {
    if (request === serial) error.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}
async function upload(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  if (busy.value || !canSubmit.value) return
  if (images.value.length + files.length > 3) {
    error.value = '每份投稿最多 3 张照片'
    return
  }
  const request = serial
  busy.value = true
  error.value = ''
  try {
    for (const file of files) {
      const asset = await api.upload(file)
      if (!alive || request !== serial) return
      images.value.push(asset)
    }
  } catch (cause) {
    if (request === serial) error.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}
async function saveAnswer() {
  if (busy.value || !call.value || !canSubmit.value) return
  const request = serial
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    const next = await memoryCalls.submit(circleId.value, call.value.id, {
      revision: answerRevision.value,
      body: answer.value,
      mediaIds: images.value.map((m) => m.id),
    })
    if (!alive || request !== serial) return
    accept(next)
    notice.value = '你的回答已保存，可以在截止前修改。'
  } catch (cause) {
    if (request === serial) error.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}
async function closeCall() {
  if (busy.value || !call.value) return
  const request = serial
  busy.value = true
  error.value = ''
  try {
    const next = await memoryCalls.close(circleId.value, call.value.id, call.value.revision)
    if (alive && request === serial) accept(next)
  } catch (cause) {
    if (request === serial) error.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}
async function reveal() {
  if (busy.value || !call.value || !confirmed.value) return
  const request = serial
  busy.value = true
  error.value = ''
  try {
    const next = await memoryCalls.reveal(
      circleId.value,
      call.value.id,
      call.value.revision,
      selected.value,
    )
    if (!alive || request !== serial) return
    accept(next)
    notice.value = '已整理成共同记录，每位朋友的回答保留为独立补充。'
    space.refreshKey++
  } catch (cause) {
    if (request === serial) {
      error.value = errorMessage(cause)
      confirmed.value = false
    }
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="gallery-calls-page">
  <div class="memory-calls space-y-5">
    <RouterLink
      :to="callId ? '/circles/' + circleId + '/memory-calls' : '/circles/' + circleId"
      class="text-link"
      ><ArrowLeft :size="13" />{{ callId ? '返回回忆征集' : '回到圈子' }}</RouterLink
    >
    <PageHeader :eyebrow="(circle?.name || '圈内') + ' · 一人一段，一起记住'" :title="call?.title || '回忆征集'" description="同一个问题，不同的视角。把每个人记得的片段，慢慢收在一起。">
      <template #actions>
        <button class="button button-small" :disabled="loading || busy" @click="load()">刷新</button
        ><button
          v-if="!callId && manager && active"
          class="button button-primary button-small"
          :disabled="busy"
          @click="openForm()"
        >
          <Plus :size="14" />发起征集
        </button>
      </template>
    </PageHeader>
    <p v-if="error" class="error-text" role="alert">{{ error }}</p>
    <p v-if="notice" class="text-sm text-[var(--theme-muted)]" role="status">{{ notice }}</p>
    <p v-if="circle && !active" class="text-sm text-[var(--theme-muted)]">
      圈子已归档，仍可阅读征集和共同记录。
    </p>
    <div :aria-busy="loading" role="status" v-if="loading && !detail && !items.length" class="loading">
      <LoaderCircle :size="18" class="spinner" />正在翻开回忆征集…
    </div>
    <template v-if="!callId">
      <section class="paper-panel p-5 text-sm leading-6 text-[var(--theme-muted)]">
        <LockKeyhole
          :size="16"
          class="inline mr-1"
        />用同一个问题，收集每个人的记忆。可以边写边分享，也可以先密封，结束后由发起人挑选，一起整理成共同记录。
      </section>
      <article v-for="item in items" :key="item.id" class="paper-panel p-5">
        <p class="text-xs text-[var(--theme-muted)]">
          {{ statusText(item) }} ·
          {{ item.revealMode === 'SEALED' ? '密封征集' : '提交后圈内可见' }}
        </p>
        <RouterLink
          :to="'/circles/' + circleId + '/memory-calls/' + item.id"
          class="block mt-2 text-lg font-medium text-[var(--theme-ink)]"
          >{{ item.title }}</RouterLink
        >
        <p class="post-text mt-2">{{ item.prompt }}</p>
        <p class="mt-3 text-xs text-[var(--theme-muted)]">
          {{ item.organizer.displayName }} 发起 · {{ dateText(item.deadline) }} 截止
        </p>
      </article>
      <p
        v-if="!loading && !error && !items.length"
        class="paper-panel p-8 text-center text-sm text-[var(--theme-muted)]"
      >
        还没有回忆征集，留一个问题，等朋友来回答。
      </p>
      <button
        v-if="listCursor"
        class="button w-full"
        :disabled="loading || busy"
        @click="load(true)"
      >
        再看一些征集
      </button>
    </template>
    <template v-else-if="detail && call">
      <section class="paper-panel p-5 space-y-4">
        <p class="text-xs text-[var(--theme-muted)]">
          {{ statusText(call) }} · {{ dateText(call.deadline) }} 截止 ·
          {{ call.organizer.displayName }} 发起
        </p>
        <h2 class="text-sm font-medium text-[var(--theme-ink)]">我们一起回答的问题</h2>
        <p class="post-text">{{ call.prompt }}</p>
        <p class="text-xs leading-6 text-[var(--theme-muted)]">
          {{
            call.revealMode === 'SEALED'
              ? '回答先密封保存，结束前仅本人可读；结束后发起人可以审阅，只有选中的回答会整理进共同记录。密封征集创建后不再修改约定。'
              : '提交后当前圈友即可阅读；结束后发起人挑选回答，整理成共同记录。'
          }}
        </p>
        <div class="flex flex-wrap gap-2">
          <button
            v-if="call.canEdit"
            class="button button-small"
            :disabled="busy"
            @click="openForm(true)"
          >
            编辑征集</button
          ><button
            v-if="call.canClose && !expired"
            class="button button-small"
            :disabled="busy"
            @click="closing = true"
          >
            提前结束征集</button
          ><button
            v-if="call.resultPostId"
            class="button button-primary button-small"
            @click="space.postId = call.resultPostId"
          >
            阅读共同记录
          </button>
        </div>
        <p v-if="call.status === 'REVEALED' && !call.resultPostId" class="text-sm text-[var(--theme-muted)]">
          征集已揭晓，整理出的记录目前不可读取。
        </p>
        <p v-if="expired && call.status === 'OPEN'" class="text-sm text-[var(--theme-muted)]">
          已到截止时间，请刷新查看审阅状态。
        </p>
      </section>
      <form :aria-busy="busy" v-if="canSubmit" class="paper-panel p-5 space-y-4" @submit.prevent="saveAnswer">
        <h2 class="text-base">{{ detail.mySubmission ? '修改我的回答' : '写下我的回答' }}</h2>
        <label class="field"
          ><span class="field-label">你的回答</span
          ><textarea
            v-model="answer"
            required
            maxlength="5000"
            rows="6"
            :disabled="busy"
            placeholder="从你的视角，补上这段记忆…"
          />
        </label>
        <div class="flex flex-wrap gap-3">
          <div v-for="image in images" :key="image.id" class="relative">
            <ResponsiveImage :src="image.url" :width="image.width" :height="image.height" sizes="96px" alt="投稿照片" class="h-24 w-24 rounded-xl object-cover" /><button
              type="button"
              class="button button-small mt-1"
              :disabled="busy"
              :aria-label="'移除照片 ' + image.id"
              @click="images = images.filter((m) => m.id !== image.id)"
            >
              <Trash2 :size="12" />移除
            </button>
          </div>
        </div>
        <label class="field"
          ><span class="field-label">添加照片（最多 3 张）</span
          ><input
            type="file"
            accept="image/jpeg,image/png"
            multiple
            :disabled="busy || images.length >= 3"
            @change="upload"
        /></label>
        <p class="text-xs text-[var(--theme-muted)]">
          {{
            call.revealMode === 'SEALED'
              ? '回答暂不向圈友或发起人展示；截止后发起人可审阅。'
              : '保存后，当前圈友可以阅读你的回答。'
          }}入选后会以你的名字作为共同补充展示。
        </p>
        <button class="button button-primary" :disabled="busy || !answer.trim()">
          <Send :size="14" />{{ busy ? '正在保存…' : '保存我的回答' }}
        </button>
      </form>
      <section class="space-y-4">
        <div class="flex flex-wrap justify-between gap-3">
          <h2 class="text-base">{{ call.canReveal ? '审阅与挑选' : '可以阅读的回答' }}</h2>
          <button
            v-if="call.canReveal"
            class="button button-primary button-small"
            :disabled="busy || !selected.length || selected.length > 50"
            @click="openPreview"
          >
            预览入选内容（{{ selected.length }}）
          </button>
        </div>
        <p v-if="call.canReveal" class="text-xs leading-6 text-[var(--theme-muted)]">
          勾选要收录的回答，最多 50
          份。预览确认后，问题会成为引子，每个人的回答和照片保留为独立补充。
        </p>
        <p v-if="!detail.submissions.length" class="text-sm text-[var(--theme-muted)]">
          {{
            call.status === 'REVEALED'
              ? '入选回答已移入共同记录；未入选的密封回答仍受原有权限保护。'
              : call.revealMode === 'SEALED' && !call.canReveal
                ? '这里只展示你自己的回答，不显示其他人的投稿信息。'
                : '暂时没有可以阅读的回答。'
          }}
        </p>
        <article
          v-for="submission in detail.submissions"
          :key="submission.id"
          class="paper-panel p-5 space-y-3"
        >
          <div class="flex items-center justify-between gap-3">
            <div class="flex items-center gap-2">
              <Avatar :user="submission.author" :size="28" /><span class="text-sm">{{
                submission.author.displayName
              }}</span>
            </div>
            <label v-if="call.canReveal" class="text-sm flex gap-2 items-center"
              ><input
                v-model="selected"
                type="checkbox"
                :value="submission.id"
                :disabled="busy"
              />收录这份回答</label
            >
          </div>
          <p class="post-text">{{ submission.body }}</p>
          <div class="flex flex-wrap gap-2">
            <img
              v-for="image in submission.images"
              :key="image.id"
              :src="image.url"
              alt="回答中的照片"
              class="h-32 max-w-full rounded-xl object-cover"
              loading="lazy"
            />
          </div>
          <p class="text-xs text-[var(--theme-muted)]">{{ dateText(submission.updatedAt) }} 保存</p>
        </article>
        <button
          v-if="detail.nextCursor"
          class="button w-full"
          :disabled="loading || busy"
          @click="load(true)"
        >
          继续阅读回答
        </button>
      </section>
    </template>
    <BaseModal
      :open="formOpen"
      :title="editing ? '编辑回忆征集' : '发起回忆征集'"
      :busy="busy"
      @close="formOpen = false"
    >
      <form :aria-busy="busy" class="space-y-4" @submit.prevent="saveCall">
        <label class="field"
          ><span class="field-label">征集标题</span
          ><input
            v-model="title"
            required
            maxlength="100"
            :disabled="busy"
            placeholder="比如：那年夏天，我们记得什么"
        /></label>
        <label class="field"
          ><span class="field-label">统一问题</span
          ><textarea
            v-model="prompt"
            required
            maxlength="2000"
            rows="4"
            :disabled="busy"
            placeholder="留一个大家都能从自己的角度回答的问题"
          />
        </label>
        <label class="field"
          ><span class="field-label">截止时间</span
          ><input v-model="deadline" required type="datetime-local" :disabled="busy"
        /></label>
        <label class="field"
          ><span class="field-label">揭晓方式</span
          ><AppSelect v-model="mode" :disabled="busy">
            <option value="SEALED">先密封，结束后挑选揭晓</option>
            <option value="IMMEDIATE">提交后圈内可见</option>
          </AppSelect></label
        >
        <p class="text-xs leading-6 text-[var(--theme-ink)]">
          {{
            mode === 'SEALED'
              ? '密封回答在结束前仅作者可读，发起人也不能提前查看。创建后不可修改问题和揭晓方式。'
              : '回答提交后，当前圈友即可阅读。有人投稿后，问题与揭晓约定不能再修改。'
          }}
        </p>
        <p v-if="error" class="error-text" role="alert">{{ error }}</p>
        <button class="button button-primary" :disabled="busy">
          {{ busy ? '正在保存…' : editing ? '保存征集' : '创建征集' }}
        </button>
      </form>
    </BaseModal>
    <BaseModal :open="closing" title="提前结束征集" :busy="busy" @close="closing = false"
      ><p class="text-sm leading-7">
        结束后，圈友将不能再提交或修改回答。密封稿件会开放给你审阅，挑选并确认后才整理成共同记录。
      </p>
      <p v-if="error" class="error-text mt-3" role="alert">{{ error }}</p>
      <button class="button button-primary mt-5" :disabled="busy" @click="closeCall">
        确认结束，开始审阅
      </button></BaseModal
    >
    <BaseModal
      :open="preview"
      title="预览共同记录"
      :busy="busy"
      @close="closePreview"
    >
      <div class="space-y-5">
        <p v-if="error" class="error-text" role="alert">{{ error }}</p>
        <h2 class="text-lg">{{ call?.title }}</h2>
        <p class="post-text">{{ call?.prompt }}</p>
        <article
          v-for="submission in chosen"
          :key="submission.id"
          class="border-t border-[var(--theme-line)] pt-4 space-y-3"
        >
          <h3 class="text-sm text-[var(--theme-ink)]">{{ submission.author.displayName }} 的补充</h3>
          <p class="post-text">{{ submission.body }}</p>
          <div class="flex flex-wrap gap-2">
            <img
              v-for="image in submission.images"
              :key="image.id"
              :src="image.url"
              alt="入选照片"
              class="h-24 rounded-xl object-cover"
            />
          </div>
        </article>
        <label class="flex gap-2 text-sm leading-6"
          ><input
            v-model="confirmed"
            type="checkbox"
            :disabled="busy"
          />我已预览，确认将这些回答及照片整理为圈内共同记录</label
        ><button
          class="button button-primary"
          :disabled="busy || !confirmed || !chosen.length"
          @click="reveal"
        >
          {{ busy ? '正在整理…' : '确认揭晓并整理' }}
        </button>
      </div>
    </BaseModal>
  </div>
  </section>
</template>

<style scoped>
.memory-calls {
  overflow-wrap: anywhere;
}
.memory-calls input:not([type='checkbox']):not([type='file']),
.memory-calls textarea,
.memory-calls select {
  width: 100%;
  min-width: 0;
}
.memory-calls input[type='checkbox'] {
  flex-shrink: 0;
  accent-color: var(--theme-focus);
}
</style>
