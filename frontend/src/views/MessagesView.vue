<script setup lang="ts">
import AppSelect from '../components/AppSelect.vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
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
  ArrowDown,
  MoreHorizontal,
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
import { messageDayKey, messageDayLabel, messageTime } from '../lib/message-display'
import { useConfirmationStore } from '../stores/confirmation'
import { useAuthStore } from '../stores/auth'
import { mergeConversations, mergeMessageThread } from '../lib/message-state'
import { readMessageDraft, saveMessageDraft } from '../lib/message-drafts'
import { registerLocalEditor } from '../lib/local-drafts'
import Avatar from '../components/Avatar.vue'
import BaseModal from '../components/BaseModal.vue'
import FilterSelect from '../components/FilterSelect.vue'
import MessageSafetyPanel from '../components/MessageSafetyPanel.vue'
import type { ReportReason } from '../types'
import { useDetailsMenu } from '../composables/use-details-menu'
import PageHeader from '../components/PageHeader.vue'

const route = useRoute(),
  router = useRouter(),
  confirmation = useConfirmationStore(),
  auth = useAuthStore()
const messageOptions = useDetailsMenu()
const conversations = ref<Conversation[]>([]),
  contacts = ref<Person[]>([]),
  thread = ref<MessageThread>()
const preferences = ref<Preference>(),
  author = ref<Author>(),
  authorLoading = ref(false)
const nextCursor = ref<number>(),
  nextPageToken = ref<string>(),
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
  ownerId: number
  draftTarget: string
}>()
let serial = 0,
  listSerial = 0,
  mounted = true
let timer: ReturnType<typeof setInterval> | undefined
let conversationPages = 1
const layout = ref<HTMLElement>(),
  messageScroll = ref<HTMLElement>()
const layoutHeight = ref(480),
  atLatest = ref(true),
  newMessages = ref(0),
  readError = ref('')
let layoutObserver: ResizeObserver | undefined,
  layoutFrame = 0,
  scrollFrame = 0
let revealComposer = false
let readInFlight = false,
  readPosition = 0,
  readSerial = 0
const selectedId = computed(() => {
  const value = Number(route.params.id)
  return Number.isSafeInteger(value) && value > 0 ? value : undefined
})
const displayedMessages = computed(() =>
  (thread.value?.messages ?? []).map((message, index, messages) => ({
    ...message,
    dayStart:
      index === 0 ||
      messageDayKey(message.createdAt) !== messageDayKey(messages[index - 1]!.createdAt),
  })),
)
watch(selectedId, () => messageOptions.close())
const draftTarget = computed(() =>
  selectedId.value
    ? 'thread:' + selectedId.value
    : typeof route.query.author === 'string'
      ? 'author:' + route.query.author
      : composing.value
        ? 'contact:' + (contactId.value ?? 'new')
        : '',
)
const pendingHere = computed(
  () => !!pending.value && pending.value.draftTarget === draftTarget.value,
)
let activeDraft: { ownerId: number; target: string } | undefined
watch(
  [() => auth.user?.id, draftTarget],
  ([ownerId, target]) => {
    activeDraft = ownerId && target ? { ownerId, target } : undefined
    body.value = activeDraft ? readMessageDraft(activeDraft.ownerId, activeDraft.target) : ''
  },
  { immediate: true, flush: 'sync' },
)
watch(
  body,
  (value) => {
    if (activeDraft && !auth.contentHidden)
      saveMessageDraft(activeDraft.ownerId, activeDraft.target, value)
  },
  { flush: 'sync' },
)
const unregisterEditor = registerLocalEditor(async () => {
  if (pending.value || busy.value)
    throw new Error('私信发送结果尚未确认，请先完成发送或重试原消息，再更新页面。')
  if (
    activeDraft &&
    !auth.contentHidden &&
    !saveMessageDraft(activeDraft.ownerId, activeDraft.target, body.value)
  )
    throw new Error('私信文字尚未保存，请先复制输入框里的文字，或发送成功后再更新。')
})

function updateLayout() {
  cancelAnimationFrame(layoutFrame)
  layoutFrame = requestAnimationFrame(() => {
    const element = layout.value
    if (!element) return
    const viewport = window.visualViewport
    const viewportBottom = (viewport?.offsetTop ?? 0) + (viewport?.height ?? window.innerHeight)
    // 使用文档中的顶部位置，避免页面每滚动一次又把滚动距离加进高度。
    const documentTop = element.getBoundingClientRect().top + window.scrollY
    const pane = element.querySelector<HTMLElement>('.message-pane')
    const fixedHeight = Array.from(pane?.children ?? []).reduce(
      (total, child) =>
        child.matches('.message-scroll, .message-empty, .message-loading, .message-compose-details')
          ? total
          : total + child.getBoundingClientRect().height,
      0,
    )
    // 为页面底部的安全入口留出空间，正常高度只滚动聊天历史。
    layoutHeight.value = Math.max(
      220,
      Math.ceil(fixedHeight + 80),
      Math.floor(viewportBottom - documentTop - 56),
    )
    if (revealComposer) {
      revealComposer = false
      void nextTick().then(() => {
        const composer = element.querySelector<HTMLElement>('.message-composer')
        if (!mounted || !composer) return
        const overflow = composer.getBoundingClientRect().bottom - viewportBottom + 12
        if (overflow > 0) window.scrollBy({ top: Math.ceil(overflow), behavior: 'instant' })
      })
    }
  })
}
function showComposer() {
  revealComposer = true
  updateLayout()
}
watch(
  () => [thread.value?.conversation.id, composing.value],
  async () => {
    await nextTick()
    showComposer()
  },
)
function latestPosition() {
  const element = messageScroll.value
  return !element || element.scrollHeight - element.clientHeight - element.scrollTop < 36
}
function captureAnchor() {
  const container = messageScroll.value
  if (!container) return
  const top = container.getBoundingClientRect().top
  const element = Array.from(container.querySelectorAll<HTMLElement>('[data-message-id]')).find(
    (item) => item.getBoundingClientRect().bottom > top,
  )
  return {
    id: element?.dataset.messageId,
    offset: element ? element.getBoundingClientRect().top - top : 0,
    top: container.scrollTop,
  }
}
async function present(result: MessageThread, older = false, forceLatest = false) {
  const current = serial,
    previous = thread.value,
    anchor = captureAnchor()
  const follow = forceLatest || !previous || latestPosition()
  const lastId = previous?.messages.at(-1)?.id ?? 0
  const unseen = result.messages.filter((message) => !message.mine && message.id > lastId).length
  thread.value = mergeMessageThread(previous, result, older)
  await nextTick()
  if (!mounted || current !== serial) return
  const container = messageScroll.value
  if (!container) return
  if (!older && follow) {
    container.scrollTop = container.scrollHeight
    newMessages.value = 0
  } else if (anchor) {
    const element = Array.from(container.querySelectorAll<HTMLElement>('[data-message-id]')).find(
      (item) => item.dataset.messageId === anchor.id,
    )
    container.scrollTop += element
      ? element.getBoundingClientRect().top - container.getBoundingClientRect().top - anchor.offset
      : anchor.top - container.scrollTop
    if (!older) newMessages.value += unseen
  }
  onMessageScroll()
}
function visibleReadPosition() {
  const container = messageScroll.value
  if (
    !container ||
    document.hidden ||
    !document.hasFocus() ||
    document.querySelector('dialog[open]')
  )
    return 0
  const rect = container.getBoundingClientRect(),
    viewport = window.visualViewport
  const top = Math.max(rect.top, viewport?.offsetTop ?? 0)
  const bottom = Math.min(
    rect.bottom,
    (viewport?.offsetTop ?? 0) + (viewport?.height ?? window.innerHeight),
  )
  if (top >= bottom || rect.width <= 0) return 0
  let visible = 0
  for (const element of container.querySelectorAll<HTMLElement>('[data-message-id]')) {
    const message = element.getBoundingClientRect()
    if (message.top < bottom && message.bottom > top)
      visible = Math.max(visible, Number(element.dataset.messageId))
  }
  return visible
}
async function markVisibleRead() {
  const id = selectedId.value,
    messageId = visibleReadPosition(),
    current = serial
  if (!id || !thread.value || readInFlight || messageId <= readPosition) return
  readInFlight = true
  const request = ++readSerial
  try {
    await socialApi.read(id, messageId)
    if (!mounted || current !== serial) return
    readPosition = messageId
    readError.value = ''
    // 请求期间到达的新消息仍保留未读；列表后续刷新以服务端统计为准。
    if (messageId >= (thread.value.messages.at(-1)?.id ?? 0)) {
      thread.value.conversation.unreadCount = 0
      const row = conversations.value.find((row) => row.id === id)
      if (row) row.unreadCount = 0
    }
  } catch {
    if (current === serial) readError.value = '已读状态暂未保存，稍后会重试。'
  } finally {
    if (request === readSerial) {
      readInFlight = false
      if (mounted && current === serial && !readError.value && visibleReadPosition() > readPosition)
        void markVisibleRead()
    }
  }
}
function onMessageScroll() {
  atLatest.value = latestPosition()
  if (atLatest.value) newMessages.value = 0
  cancelAnimationFrame(scrollFrame)
  scrollFrame = requestAnimationFrame(() => {
    void markVisibleRead()
  })
}
async function jumpLatest() {
  await nextTick()
  if (messageScroll.value) messageScroll.value.scrollTop = messageScroll.value.scrollHeight
  onMessageScroll()
}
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
    let result = await socialApi.conversations(
      more ? nextCursor.value : undefined,
      more ? nextPageToken.value : undefined,
    )
    if (!mounted || current !== listSerial) return
    let items = result.items
    if (!more) {
      // 按新排序重新读取已展开的页，避免刷新丢掉列表后面的聊天。
      for (
        let page = 1;
        page < conversationPages && (result.nextPageToken || result.nextCursor);
        page++
      ) {
        result = await socialApi.conversations(
          result.nextCursor ?? undefined,
          result.nextPageToken ?? undefined,
        )
        if (!mounted || current !== listSerial) return
        items = mergeConversations(items, result.items)
      }
    } else conversationPages++
    conversations.value = mergeConversations(more ? conversations.value : [], items)
    nextCursor.value = result.nextCursor ?? undefined
    nextPageToken.value = result.nextPageToken ?? undefined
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
    const previousLast = thread.value?.messages.at(-1)?.id
    let gapCursor = result.nextCursor
    while (
      !more &&
      previousLast &&
      result.messages[0] &&
      result.messages[0].id > previousLast &&
      gapCursor
    ) {
      const gap = await socialApi.thread(id, gapCursor)
      if (!mounted || current !== serial) return
      result.messages = [...gap.messages, ...result.messages]
      gapCursor = gap.nextCursor
    }
    await present(result, more)
  } catch (cause) {
    if (mounted && current === serial) {
      if (axios.isAxiosError(cause) && [401, 403, 404].includes(cause.response?.status ?? 0))
        thread.value = undefined
      if (!quiet) actionError.value = errorMessage(cause)
      if (!thread.value) updateLayout()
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
    readPosition = 0
    readInFlight = false
    ++readSerial
    newMessages.value = 0
    readError.value = ''
    atLatest.value = true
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
  contactId.value = undefined
  composing.value = true
}
async function cancelComposing() {
  composing.value = false
  actionError.value = ''
  if (typeof route.query.author === 'string') await router.push('/messages')
}
async function resumePending() {
  const input = pending.value
  if (!input) return
  if (input.id) await router.push('/messages/' + input.id)
  else {
    await router.push(
      input.authorKey ? { path: '/messages', query: { author: input.authorKey } } : '/messages',
    )
    contactId.value = input.targetUserId
    composing.value = true
  }
}
async function send() {
  if (pending.value && !pendingHere.value) {
    actionError.value = '请先回到上次聊天确认待重试的消息。'
    return
  }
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
      ownerId: auth.user!.id,
      draftTarget: draftTarget.value,
    }
  }
  const input = pending.value,
    current = ++serial
  threadLoading.value = false
  busy.value = true
  actionError.value = ''
  try {
    const result = input.id
      ? await socialApi.send(input.id, input.body, input.requestKey)
      : await socialApi.start(input)
    if (!mounted || auth.user?.id !== input.ownerId || auth.contentHidden) return
    saveMessageDraft(input.ownerId, input.draftTarget, '')
    pending.value = undefined
    if (draftTarget.value === input.draftTarget) body.value = ''
    if (current === serial) {
      if (selectedId.value !== result.conversation.id)
        await router.push('/messages/' + result.conversation.id)
      if (!mounted || selectedId.value !== result.conversation.id) return
      await present(result, false, true)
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
    if (current === serial) await present(result)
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
    onMessageScroll()
  }
}
onMounted(async () => {
  updateLayout()
  layoutObserver = new ResizeObserver(() => {
    updateLayout()
    if (atLatest.value) void jumpLatest()
  })
  if (layout.value?.parentElement) layoutObserver.observe(layout.value.parentElement)
  if (layout.value) layoutObserver.observe(layout.value)
  window.addEventListener('resize', showComposer)
  window.addEventListener('scroll', updateLayout, { passive: true })
  window.addEventListener('focus', onMessageScroll)
  window.visualViewport?.addEventListener('resize', showComposer)
  window.visualViewport?.addEventListener('scroll', updateLayout)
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
  unregisterEditor()
  layoutObserver?.disconnect()
  cancelAnimationFrame(layoutFrame)
  cancelAnimationFrame(scrollFrame)
  window.removeEventListener('resize', showComposer)
  window.removeEventListener('scroll', updateLayout)
  window.removeEventListener('focus', onMessageScroll)
  window.visualViewport?.removeEventListener('resize', showComposer)
  window.visualViewport?.removeEventListener('scroll', updateLayout)
  document.removeEventListener('visibilitychange', visibility)
})
</script>

<template>
  <PageHeader compact title="私信" class="gallery-messages-heading">
    <template #actions>
      <button class="button" @click="settingsOpen = true"><Settings2 :size="14" />接收设置</button>
      <button class="button button-primary" :disabled="busy || !!pending" @click="createNew">
        <Plus :size="14" />发起聊天
      </button>
    </template>
  </PageHeader>
  <p v-if="error" class="error-text mb-4" role="alert">{{ error }}</p>
  <p v-if="actionError && !settingsOpen && !reportId" class="error-text mb-4" role="alert">
    {{ actionError }}
  </p>
  <p v-if="pending && !pendingHere" class="field-hint mb-3" role="status">
    上次发送尚未确认，请先
    <RouterLink v-if="pending.id" :to="'/messages/' + pending.id" class="text-link"
      >回到上次聊天</RouterLink
    >
    <button v-else type="button" class="text-link" @click="resumePending">回到上次聊天</button>
    重试原消息。
  </p>
  <div
    ref="layout"
    class="message-layout paper-panel"
    :class="{ 'message-has-selection': !!selectedId || composing }"
    :style="{ height: layoutHeight + 'px' }"
  >
    <section class="conversation-list" aria-label="聊天列表">
      <div class="social-actions conversation-list-heading">
        <h2 class="font-medium text-sm">聊天与申请</h2>
        <button class="icon-button" aria-label="刷新私信" :disabled="loading" @click="load()">
          <RefreshCw :size="15" />
        </button>
      </div>
      <p
        :aria-busy="loading"
        v-if="loading && !conversations.length"
        class="field-hint p-4"
        role="status"
      >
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
          <div class="conversation-row-heading">
            <strong class="truncate text-sm">{{ row.peer.displayName }}</strong
            ><time :datetime="row.updatedAt">{{ relativeDate(row.updatedAt) }}</time>
          </div>
          <div class="conversation-row-preview">
            <p class="truncate">{{ statusLabel(row) || row.preview }}</p>
            <span v-if="row.unreadCount" class="badge">{{ row.unreadCount }}</span>
          </div>
        </div>
      </RouterLink>
      <button
        v-if="nextPageToken || nextCursor"
        class="text-link m-4"
        :disabled="loading"
        @click="load(true)"
      >
        更多聊天
      </button>
    </section>
    <section class="message-pane" aria-label="聊天内容">
      <template v-if="thread">
        <div class="message-pane-header">
          <RouterLink to="/messages" class="icon-button message-back" aria-label="返回聊天列表"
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
          <details
            v-if="thread.conversation.status === 'ACCEPTED' && !thread.conversation.blocked"
            :ref="messageOptions.bind"
            class="message-options"
            @keydown="messageOptions.onKeydown"
            @click="messageOptions.onClick"
          >
            <summary class="icon-button" aria-label="聊天设置">
              <MoreHorizontal :size="18" />
            </summary>
            <div class="message-options-menu paper-panel">
              <button
                v-if="thread.conversation.status === 'ACCEPTED'"
                type="button"
                class="text-link"
                :disabled="busy"
                @click="decide('REFUSE')"
              >
                不再接收这个聊天
              </button>
            </div>
          </details>
        </div>
        <div
          ref="messageScroll"
          class="message-scroll"
          tabindex="0"
          aria-label="聊天消息"
          @scroll.passive="onMessageScroll"
        >
          <button
            v-if="thread.nextCursor"
            class="text-link mx-auto mb-4"
            :disabled="threadLoading"
            @click="loadThread(true)"
          >
            查看更早消息
          </button>
          <template v-for="message in displayedMessages" :key="message.id">
            <div v-if="message.dayStart" class="message-day-divider">
              <time :datetime="message.createdAt">{{ messageDayLabel(message.createdAt) }}</time>
            </div>
            <article
              :data-message-id="message.id"
              class="message-line"
              :class="{ mine: message.mine }"
            >
              <div class="message-bubble">
                <p class="whitespace-pre-wrap wrap-anywhere">{{ message.body }}</p>
                <time
                  class="message-time"
                  :datetime="message.createdAt"
                  :title="messageDayLabel(message.createdAt) + ' ' + messageTime(message.createdAt)"
                  >{{ messageTime(message.createdAt) }}</time
                >
              </div>
              <button
                v-if="!message.mine && !message.removed"
                class="icon-button message-report self-end"
                :aria-label="'举报消息 ' + message.id"
                @click="openReport(message.id)"
              >
                <Flag :size="12" />
              </button>
            </article>
          </template>
        </div>
        <div v-if="!atLatest" class="message-latest">
          <button type="button" class="button button-small" @click="jumpLatest">
            <ArrowDown :size="14" />{{
              newMessages ? newMessages + ' 条新消息 · 回到最新' : '回到最新消息'
            }}
          </button>
        </div>
      </template>
      <template v-else-if="composing">
        <div class="message-pane-header">
          <button
            type="button"
            class="icon-button message-back"
            aria-label="返回聊天列表"
            @click="cancelComposing"
          >
            <ArrowLeft :size="17" />
          </button>
          <div class="min-w-0 flex-1">
            <h2 class="font-medium text-sm truncate">给{{ newTarget }}发消息</h2>
            <p class="field-hint">选择圈友或向公开作者发送第一条问候</p>
          </div>
        </div>
        <div class="message-compose-details p-5 flex-1 min-h-0 overflow-y-auto">
          <p :aria-busy="authorLoading" v-if="authorLoading" class="field-hint mb-3" role="status">
            正在读取公开作者…
          </p>
          <label v-if="!route.query.author" class="field"
            ><span class="field-label">选择圈友</span
            ><AppSelect v-model="contactId" class="input" :disabled="!!pending">
              <option :value="undefined">请选择</option>
              <option v-for="person in contacts" :key="person.id" :value="person.id">
                {{ person.displayName }}
              </option>
            </AppSelect></label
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
      </template>
      <div v-else-if="threadLoading" class="message-loading" role="status" aria-busy="true">
        正在读取聊天…
      </div>
      <div v-else class="message-empty">
        <MessageCircle :size="36" class="opacity-50" />
        <h2 class="text-lg mt-4">{{ selectedId ? '聊天暂时未能读取' : '从一句问候开始' }}</h2>
        <p class="field-hint mt-2">
          {{ selectedId ? '请重新读取聊天。' : '选择一个聊天，或给圈友写句话。' }}
        </p>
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
      <form
        :aria-busy="busy"
        v-if="thread?.conversation.canSend || composing || pendingHere"
        class="message-composer"
        @submit.prevent="send"
      >
        <div class="message-compose-row">
          <label class="field"
            ><span class="field-label">{{ composing ? '第一条消息' : '写一条消息' }}</span
            ><textarea
              v-model="body"
              class="input"
              rows="2"
              maxlength="2000"
              :disabled="busy || !!pending"
              placeholder="写一条消息…"
              @keydown.ctrl.enter.prevent="send"
              @keydown.meta.enter.prevent="send"
            />
          </label>
          <button
            class="button button-primary button-small"
            :disabled="
              busy ||
              authorLoading ||
              (!!pending && !pendingHere) ||
              (!pending && (!body.trim() || (composing && !!route.query.author && !author)))
            "
          >
            <Send :size="14" />{{ pendingHere && !busy ? '重试原消息' : '发送消息' }}
          </button>
        </div>
        <p v-if="pendingHere && !busy" role="status" class="field-hint mt-2">
          上次发送尚未确认，请重试原消息，系统会避免重复发送。
        </p>
        <div class="message-compose-meta">
          <span>Ctrl / ⌘ + Enter 发送</span><span>{{ body.length }} / 2000</span>
        </div>
      </form>
      <div v-else-if="thread" class="p-4 field-hint">
        {{
          thread.conversation.status === 'PENDING'
            ? '等待对方接收后才能继续聊天。'
            : '当前会话已拒收、屏蔽或不符合对方接收设置。'
        }}
      </div>
      <p v-if="readError" class="field-hint px-3 py-1" role="status">{{ readError }}</p>
    </section>
  </div>
  <div class="social-actions message-safety-actions">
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
        ><AppSelect v-model="reason" class="input">
          <option value="HARASSMENT">骚扰或攻击</option>
          <option value="SPAM">垃圾或误导信息</option>
          <option value="PRIVACY">侵犯隐私</option>
          <option value="OTHER">其他</option>
        </AppSelect></label
      ><label class="field mt-4"
        ><span class="field-label">补充说明（可选）</span
        ><textarea v-model="details" maxlength="1000" class="input" />
      </label>
      <p v-if="actionError" role="alert" class="error-text mt-3">{{ actionError }}</p>
      <button class="button button-primary mt-5" :disabled="busy">提交私信举报</button>
    </form></BaseModal
  >
</template>
