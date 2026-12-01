<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  MessageCircle,
  Plus,
  RefreshCw,
  Send,
  Settings2,
  Shield,
  Flag,
  ArrowLeft,
} from '@lucide/vue'
import axios from 'axios'
import {
  socialApi,
  type Conversation,
  type Person,
  type MessageThread,
  type Preference,
  type Author,
} from '../lib/social-api'
import { errorMessage } from '../lib/api'
import { activityRequestKey } from '../lib/activity-time'
import { relativeDate } from '../lib/format'
import { useConfirmationStore } from '../stores/confirmation'
import Avatar from '../components/Avatar.vue'
import BaseModal from '../components/BaseModal.vue'
import FilterSelect from '../components/FilterSelect.vue'
import MessageSafetyPanel from '../components/MessageSafetyPanel.vue'
import type { ReportReason } from '../types'
import '../styles/social.css'

const route = useRoute(),
  router = useRouter(),
  confirmation = useConfirmationStore()
const conversations = ref<Conversation[]>([]),
  contacts = ref<Person[]>([]),
  thread = ref<MessageThread>()
const preferences = ref<Preference>(),
  author = ref<Author>(),
  authorLoading = ref(false)
const nextCursor = ref<number>(),
  loading = ref(false),
  threadLoading = ref(false),
  busy = ref(false)
const error = ref(''),
  actionError = ref(''),
  body = ref(''),
  contactId = ref<number>()
const composing = ref(false),
  settingsOpen = ref(false),
  reportsOpen = ref(false)
const reportId = ref<number>(),
  reason = ref<ReportReason>('HARASSMENT'),
  details = ref('')
const receiveMode = ref<Preference['receiveMode']>('REQUESTS')
const pending = ref<{
  id?: number
  targetUserId?: number
  authorKey?: string
  body: string
  requestKey: string
}>()
let serial = 0,
  listSerial = 0,
  mounted = true
let timer: ReturnType<typeof setInterval> | undefined
const selectedId = computed(() => {
  const value = Number(route.params.id)
  return Number.isSafeInteger(value) && value > 0 ? value : undefined
})
const statusLabel = (row: Conversation) =>
  row.blocked
    ? '已屏蔽'
    : row.status === 'PENDING'
      ? row.incoming
        ? '消息申请'
        : '等待接收'
      : row.status === 'DECLINED'
        ? '已拒绝'
        : row.status === 'REFUSED'
          ? '已拒收'
          : ''
const newTarget = computed(
  () =>
    author.value?.displayName ??
    contacts.value.find((p) => p.id === contactId.value)?.displayName ??
    '选择一位圈友',
)

function openReport(id: number) {
  reportId.value = id
  details.value = ''
  actionError.value = ''
}
async function load(more = false) {
  if (loading.value) return
  const current = ++listSerial
  loading.value = true
  error.value = ''
  try {
    const result = await socialApi.conversations(more ? nextCursor.value : undefined)
    if (!mounted || current !== listSerial) return
    conversations.value = more
      ? [...new Map([...conversations.value, ...result.items].map((row) => [row.id, row])).values()]
      : result.items
    nextCursor.value = result.nextCursor ?? undefined
  } catch (cause) {
    if (mounted && current === listSerial) error.value = errorMessage(cause)
  } finally {
    if (mounted && current === listSerial) loading.value = false
  }
}
async function loadThread(more = false, quiet = false) {
  const id = selectedId.value
  if (!id || threadLoading.value || busy.value) return
  const current = serial
  threadLoading.value = true
  if (!quiet) actionError.value = ''
  try {
    const result = await socialApi.thread(
      id,
      more ? (thread.value?.nextCursor ?? undefined) : undefined,
    )
    if (!mounted || current !== serial) return
    if (more && thread.value)
      result.messages = [
        ...new Map([...result.messages, ...thread.value.messages].map((m) => [m.id, m])).values(),
      ].sort((a, b) => a.id - b.id)
    thread.value = result
    const last = result.messages.at(-1)
    if (!more && last && !document.hidden) {
      await socialApi.read(id, last.id)
      if (current === serial) {
        const row = conversations.value.find((r) => r.id === id)
        if (row) row.unreadCount = 0
      }
    }
  } catch (cause) {
    if (mounted && current === serial) {
      if (axios.isAxiosError(cause) && [401, 403, 404].includes(cause.response?.status ?? 0))
        thread.value = undefined
      if (!quiet) actionError.value = errorMessage(cause)
    }
  } finally {
    if (mounted && current === serial) threadLoading.value = false
  }
}
watch(
  () => [route.params.id, route.query.author],
  async () => {
    ++serial
    thread.value = undefined
    author.value = undefined
    authorLoading.value = false
    actionError.value = ''
    threadLoading.value = false
    if (!pending.value) body.value = ''
    composing.value = !selectedId.value && typeof route.query.author === 'string'
    if (selectedId.value) {
      await loadThread()
      return
    }
    if (typeof route.query.author === 'string') {
      const current = serial
      authorLoading.value = true
      try {
        const result = await socialApi.author(route.query.author)
        if (current === serial && mounted) author.value = result
      } catch (cause) {
        if (current === serial) actionError.value = errorMessage(cause)
      } finally {
        if (current === serial && mounted) authorLoading.value = false
      }
    }
  },
  { immediate: true },
)
async function createNew() {
  await router.push('/messages')
  composing.value = true
  contactId.value = undefined
}
async function send() {
  if (busy.value || authorLoading.value || (!pending.value && !body.value.trim())) return
  if (!pending.value) {
    if (!selectedId.value && !author.value && !contactId.value) {
      actionError.value = '请先选择一位圈友'
      return
    }
    pending.value = {
      id: selectedId.value,
      ...(selectedId.value
        ? {}
        : author.value
          ? { authorKey: author.value.key }
          : { targetUserId: contactId.value }),
      body: body.value.trim(),
      requestKey: activityRequestKey(),
    }
  }
  const input = pending.value,
    current = serial
  busy.value = true
  actionError.value = ''
  try {
    const result = input.id
      ? await socialApi.send(input.id, input.body, input.requestKey)
      : await socialApi.start(input)
    if (!mounted) return
    pending.value = undefined
    body.value = ''
    if (current === serial) {
      if (selectedId.value !== result.conversation.id)
        await router.push('/messages/' + result.conversation.id)
      if (!mounted || selectedId.value !== result.conversation.id) return
      thread.value = result
      composing.value = false
    }
    await load()
  } catch (cause) {
    if (mounted) {
      actionError.value = errorMessage(cause)
      if (axios.isAxiosError(cause) && cause.response && cause.response.status < 500)
        pending.value = undefined
    }
  } finally {
    busy.value = false
  }
}
async function decide(action: 'ACCEPT' | 'DECLINE' | 'REFUSE') {
  if (!thread.value || busy.value) return
  const id = thread.value.conversation.id,
    current = serial
  if (
    action !== 'ACCEPT' &&
    !(await confirmation.ask({
      title: action === 'DECLINE' ? '拒绝这条消息申请？' : '停止接收这个聊天的消息？',
      message: '对方不能再次向这个会话发送消息。历史记录仍可查看和举报。',
      confirmLabel: '确认拒收',
    }))
  )
    return
  busy.value = true
  actionError.value = ''
  try {
    const result = await socialApi.decide(id, action)
    if (current === serial) thread.value = result
    await load()
  } catch (cause) {
    if (current === serial) actionError.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}
async function block() {
  if (!thread.value || busy.value) return
  const id = thread.value.conversation.id
  if (
    !(await confirmation.ask({
      title: '屏蔽这位聊天对象？',
      message: '屏蔽后双方不能继续发送私信，公开内容也会互相隐藏。可在社区安全中解除。',
      confirmLabel: '屏蔽',
    }))
  )
    return
  busy.value = true
  actionError.value = ''
  try {
    await socialApi.block(id)
    if (thread.value?.conversation.id === id) {
      thread.value.conversation.blocked = true
      thread.value.conversation.canSend = false
    }
    await load()
  } catch (cause) {
    actionError.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}
async function saveSettings() {
  if (busy.value) return
  busy.value = true
  actionError.value = ''
  try {
    preferences.value = await socialApi.setReceive(receiveMode.value)
    settingsOpen.value = false
  } catch (cause) {
    actionError.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}
async function report() {
  if (!reportId.value || busy.value) return
  busy.value = true
  actionError.value = ''
  try {
    await socialApi.report(reportId.value, reason.value, details.value)
    reportId.value = undefined
    reportsOpen.value = true
  } catch (cause) {
    actionError.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}
function visibility() {
  if (!document.hidden) {
    void load()
    void loadThread(false, true)
  }
}
onMounted(async () => {
  void load()
  const results = await Promise.allSettled([socialApi.contacts(), socialApi.settings()])
  if (!mounted) return
  if (results[0].status === 'fulfilled') contacts.value = results[0].value
  if (results[1].status === 'fulfilled') {
    preferences.value = results[1].value
    receiveMode.value = results[1].value.receiveMode
  }
  for (const result of results)
    if (result.status === 'rejected') error.value = errorMessage(result.reason)
  document.addEventListener('visibilitychange', visibility)
  timer = setInterval(() => {
    if (!document.hidden && !pending.value) {
      void load()
      void loadThread(false, true)
    }
  }, 12000)
})
onBeforeUnmount(() => {
  mounted = false
  ++serial
  ++listSerial
  clearInterval(timer)
  document.removeEventListener('visibilitychange', visibility)
})
</script>

<template>
  <header class="social-page-heading">
    <div>
      <p class="social-eyebrow">留一点时间，认真说话</p>
      <h1 class="page-title">私信</h1>
      <p class="page-description">圈友可以直接聊天，陌生消息由你决定是否接收。</p>
    </div>
    <div class="social-actions">
      <button class="button button-small" @click="settingsOpen = true">
        <Settings2 :size="14" />接收设置</button
      ><button
        class="button button-small button-primary"
        :disabled="busy || !!pending"
        @click="createNew"
      >
        <Plus :size="14" />发起聊天
      </button>
    </div>
  </header>
  <p v-if="error" class="error-text mb-4" role="alert">{{ error }}</p>
  <p v-if="actionError && !settingsOpen && !reportId" class="error-text mb-4" role="alert">
    {{ actionError }}
  </p>
  <div
    class="message-layout paper-panel"
    :class="{ 'message-has-selection': !!selectedId || composing }"
  >
    <section class="conversation-list" aria-label="聊天列表">
      <div class="social-actions justify-between p-4">
        <h2 class="font-medium text-sm">聊天与申请</h2>
        <button class="icon-button" aria-label="刷新私信" :disabled="loading" @click="load()">
          <RefreshCw :size="15" />
        </button>
      </div>
      <p :aria-busy="loading" v-if="loading && !conversations.length" class="field-hint p-4" role="status">
        正在读取私信…
      </p>
      <p v-else-if="!conversations.length" class="field-hint p-4 leading-6">
        还没有聊天。可以选一位圈友，或从发现页向公开作者打个招呼。
      </p>
      <RouterLink
        v-for="row in conversations"
        :key="row.id"
        :to="'/messages/' + row.id"
        class="conversation-row"
        :class="{ selected: selectedId === row.id }"
      >
        <Avatar :user="row.peer" :size="35" />
        <div class="min-w-0 flex-1">
          <div class="flex justify-between gap-2">
            <strong class="truncate text-sm">{{ row.peer.displayName }}</strong
            ><span v-if="row.unreadCount" class="badge">{{ row.unreadCount }}</span>
          </div>
          <p class="truncate text-xs mt-1 opacity-75">{{ statusLabel(row) || row.preview }}</p>
          <small class="field-hint">{{ relativeDate(row.updatedAt) }}</small>
        </div>
      </RouterLink>
      <button v-if="nextCursor" class="text-link m-4" :disabled="loading" @click="load(true)">
        更多聊天
      </button>
    </section>
    <section class="message-pane" aria-label="聊天内容">
      <div v-if="thread" class="message-pane-header">
        <RouterLink to="/messages" class="icon-button md:hidden" aria-label="返回聊天列表"
          ><ArrowLeft :size="17" /></RouterLink
        ><Avatar :user="thread.conversation.peer" :size="34" />
        <div class="min-w-0 flex-1">
          <h2 class="font-medium text-sm truncate">{{ thread.conversation.peer.displayName }}</h2>
          <p class="field-hint">{{ statusLabel(thread.conversation) || '仅你们双方可读' }}</p>
        </div>
        <button
          v-if="!thread.conversation.blocked"
          class="icon-button"
          aria-label="屏蔽聊天对象"
          :disabled="busy"
          @click="block"
        >
          <Shield :size="16" />
        </button>
      </div>
      <div v-if="thread" class="message-scroll" aria-live="polite">
        <button
          v-if="thread.nextCursor"
          class="text-link mx-auto mb-4"
          :disabled="threadLoading"
          @click="loadThread(true)"
        >
          查看更早消息
        </button>
        <article
          v-for="message in thread.messages"
          :key="message.id"
          class="message-line"
          :class="{ mine: message.mine }"
        >
          <div class="message-bubble">
            <p class="whitespace-pre-wrap wrap-anywhere">{{ message.body }}</p>
            <small>{{ relativeDate(message.createdAt) }}</small>
          </div>
          <button
            v-if="!message.mine && !message.removed"
            class="icon-button self-end"
            :aria-label="'举报消息 ' + message.id"
            @click="openReport(message.id)"
          >
            <Flag :size="12" />
          </button>
        </article>
      </div>
      <div v-else-if="composing" class="p-5">
        <h2 class="font-medium mb-4">给{{ newTarget }}发消息</h2>
        <p :aria-busy="authorLoading" v-if="authorLoading" class="field-hint mb-3" role="status">正在读取公开作者…</p>
        <label v-if="!route.query.author" class="field"
          ><span class="field-label">选择圈友</span
          ><select v-model="contactId" class="input" :disabled="!!pending">
            <option :value="undefined">请选择</option>
            <option v-for="person in contacts" :key="person.id" :value="person.id">
              {{ person.displayName }}
            </option>
          </select></label
        >
        <p v-if="author" class="field-hint leading-6">
          先发一句介绍。非圈友只能发送一条申请，对方同意后才能继续。
        </p>
        <p v-else-if="!contacts.length" class="field-hint mt-3">
          暂时没有可联系的圈友，也可以去<RouterLink class="text-link" to="/discover"
            >公开发现</RouterLink
          >认识作者。
        </p>
      </div>
      <div v-else class="message-empty">
        <MessageCircle :size="36" class="opacity-50" />
        <h2 class="text-lg mt-4">从一句问候开始</h2>
        <p class="field-hint mt-2">选择一个聊天，或给圈友写句话。</p>
        <button v-if="selectedId" class="button mt-4" @click="loadThread()">重新读取聊天</button>
      </div>
      <div
        v-if="
          thread?.conversation.status === 'PENDING' &&
          thread.conversation.incoming &&
          !thread.conversation.blocked
        "
        class="message-request"
      >
        <p class="text-sm mb-3">对方想和你聊聊。接收前，对方不能继续发消息。</p>
        <div class="social-actions">
          <button
            class="button button-primary button-small"
            :disabled="busy"
            @click="decide('ACCEPT')"
          >
            接收聊天</button
          ><button class="button button-small" :disabled="busy" @click="decide('DECLINE')">
            拒绝申请
          </button>
        </div>
      </div>
      <form :aria-busy="busy"
        v-if="thread?.conversation.canSend || composing || pending"
        class="message-composer"
        @submit.prevent="send"
      >
        <label class="field"
          ><span class="field-label">{{ composing ? '第一条消息' : '写一条消息' }}</span
          ><textarea
            v-model="body"
            class="input !min-h-24"
            maxlength="2000"
            :disabled="busy || !!pending"
            placeholder="慢慢说，对方会看到你的文字。"
          />
        </label>
        <p v-if="pending && !busy" role="status" class="field-hint mt-2">
          上次发送尚未确认，请重试原消息，系统会避免重复发送。
        </p>
        <div class="social-actions justify-between mt-3">
          <span class="field-hint">{{ body.length }} / 2000</span
          ><button
            class="button button-primary button-small"
            :disabled="
              busy ||
              authorLoading ||
              (!pending && (!body.trim() || (composing && !!route.query.author && !author)))
            "
          >
            <Send :size="14" />{{ pending && !busy ? '重试原消息' : '发送消息' }}
          </button>
        </div>
      </form>
      <div v-else-if="thread" class="p-4 field-hint">
        {{
          thread.conversation.status === 'PENDING'
            ? '等待对方接收后才能继续聊天。'
            : '当前会话已拒收、屏蔽或不符合对方接收设置。'
        }}
      </div>
      <button
        v-if="thread?.conversation.status === 'ACCEPTED'"
        class="text-link m-4 text-xs self-start"
        :disabled="busy"
        @click="decide('REFUSE')"
      >
        不再接收这个聊天
      </button>
    </section>
  </div>
  <div class="social-actions mt-5">
    <button class="text-link" @click="reportsOpen = !reportsOpen">
      <Flag :size="14" />{{ reportsOpen ? '收起举报记录' : '私信举报记录' }}</button
    ><RouterLink to="/community-safety" class="text-link ml-auto">管理屏蔽名单</RouterLink>
  </div>
  <MessageSafetyPanel v-if="reportsOpen" class="mt-5" />
  <BaseModal :open="settingsOpen" title="私信接收设置" :busy="busy" @close="settingsOpen = false"
    ><form :aria-busy="busy" @submit.prevent="saveSettings">
      <FilterSelect
        :model-value="receiveMode"
        label="谁可以给我发消息"
        :disabled="busy || !preferences"
        :options="[
          { value: 'REQUESTS', label: '圈友直接聊天，陌生人先申请' },
          { value: 'CIRCLE', label: '只接收当前圈友' },
          { value: 'NOBODY', label: '全部拒收' },
        ]"
        @update:model-value="receiveMode = $event as Preference['receiveMode']"
      />
      <p class="field-hint mt-4 leading-6">
        接收设置会用于每一次发送。历史消息仍可查看、屏蔽和举报。
      </p>
      <p v-if="actionError" role="alert" class="error-text mt-3">{{ actionError }}</p>
      <button class="button button-primary mt-5" :disabled="busy || !preferences">
        保存接收设置
      </button>
    </form></BaseModal
  >
  <BaseModal :open="!!reportId" title="举报这条私信" :busy="busy" @close="reportId = undefined"
    ><form :aria-busy="busy" @submit.prevent="report">
      <p class="field-hint mb-4">
        审核员只会读取被举报的这一条消息及你的说明。对方看不到举报人信息。
      </p>
      <label class="field"
        ><span class="field-label">举报原因</span
        ><select v-model="reason" class="input">
          <option value="HARASSMENT">骚扰或攻击</option>
          <option value="SPAM">垃圾或误导信息</option>
          <option value="PRIVACY">侵犯隐私</option>
          <option value="OTHER">其他</option>
        </select></label
      ><label class="field mt-4"
        ><span class="field-label">补充说明（可选）</span
        ><textarea v-model="details" maxlength="1000" class="input" />
      </label>
      <p v-if="actionError" role="alert" class="error-text mt-3">{{ actionError }}</p>
      <button class="button button-primary mt-5" :disabled="busy">提交私信举报</button>
    </form></BaseModal
  >
</template>
