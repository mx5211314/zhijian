<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import axios from 'axios'
import { prefersReducedMotion } from '../lib/reduced-motion'
import { useRoute, useRouter } from 'vue-router'
import { ArrowUp, CalendarDays, Check, LoaderCircle, Megaphone, Sparkles } from '@lucide/vue'
import { api, errorMessage } from '../lib/api'
import { fullDate } from '../lib/format'
import { announcementBlocks } from '../lib/announcement-body'
import { useNoticeStore } from '../stores/notice'
import { useNotificationUnreadStore } from '../stores/notification-unread'
import type { Announcement } from '../types'
import BaseModal from './BaseModal.vue'
import ListPlaceholder from './ListPlaceholder.vue'
import '../styles/announcement-reader.css'

const route = useRoute(),
  router = useRouter(),
  notice = useNoticeStore()
const kind = ref('all'),
  order = ref('newest'),
  items = ref<Announcement[]>([]),
  cursor = ref<string>()
const expandSize = 6
const expandedCount = ref(expandSize),
  timelineStart = ref<HTMLElement>(),
  continuation = ref<HTMLElement>(),
  showBackToTop = ref(false),
  markingRead = ref(false)
const visibleItems = computed(() => items.value.slice(0, expandedCount.value))
const unreadStore = useNotificationUnreadStore()
watch(() => unreadStore.lastRead, result => {
  if (result?.category !== 'announcements') return
  const revisions = new Map(result.announcements.map(item => [item.id, item.revision]))
  items.value = items.value.map(item => revisions.get(item.id) === item.revision ? { ...item, read: true } : item)
}, { flush: 'sync' })
const hasMore = computed(() => expandedCount.value < items.value.length || !!cursor.value)
const visibleDates = computed(() => {
  const first = visibleItems.value[0]?.occurredOn
  const last = visibleItems.value.at(-1)?.occurredOn
  if (!first || !last) return ''
  return first === last ? fullDate(first) : fullDate(first) + ' — ' + fullDate(last)
})
const loading = ref(false),
  error = ref(''),
  retryMore = ref(false)
const selected = ref<Announcement>(),
  detailError = ref(''),
  detailLoading = ref(false),
  detailLoadingVisible = ref(false),
  detailId = ref<number>()
const bodyBlocks = computed(() => announcementBlocks(selected.value?.body ?? ''))
const groups = computed(() => {
  const dates = new Map<string, Announcement[]>()
  for (const item of visibleItems.value) {
    const day = dates.get(item.occurredOn) ?? []
    day.push(item)
    dates.set(item.occurredOn, day)
  }
  return [...dates].map(([date, entries]) => ({ date, entries }))
})
let serial = 0,
  detailSerial = 0
let disposed = false
let controller: AbortController | undefined
let detailController: AbortController | undefined
let detailTimer: ReturnType<typeof setTimeout> | undefined
let scrollFrame = 0
let observer: IntersectionObserver | undefined
function checkContinuation() {
  if (typeof window === 'undefined' || scrollFrame) return
  scrollFrame = window.requestAnimationFrame(() => {
    scrollFrame = 0
    showBackToTop.value = window.scrollY > 400
    const bounds = continuation.value?.getBoundingClientRect()
    if (
      bounds &&
      bounds.top <= window.innerHeight + 160 &&
      bounds.bottom >= 0 &&
      hasMore.value &&
      !loading.value &&
      !markingRead.value &&
      !error.value
    )
      void expandMore()
  })
}
onMounted(() => {
  if (typeof window === 'undefined') return
  if (typeof IntersectionObserver !== 'undefined') {
    observer = new IntersectionObserver(checkContinuation, { rootMargin: '160px 0px' })
    if (continuation.value) observer.observe(continuation.value)
  }
  window.addEventListener('scroll', checkContinuation, { passive: true })
  window.addEventListener('resize', checkContinuation)
  checkContinuation()
})
watch(
  continuation,
  (element, previous) => {
    if (previous) observer?.unobserve(previous)
    if (element) observer?.observe(element)
    checkContinuation()
  },
  { flush: 'post' },
)
watch([loading, hasMore, error, markingRead, expandedCount], checkContinuation, { flush: 'post' })
async function load(more = false) {
  const request = ++serial
  const targetCount = more ? expandedCount.value + expandSize : expandSize
  controller?.abort()
  controller = new AbortController()
  if (!more) {
    cursor.value = undefined
  }
  loading.value = true
  error.value = ''
  retryMore.value = more
  try {
    const page = await api.announcements(
      { kind: kind.value, order: order.value, cursor: more ? cursor.value : undefined },
      controller.signal,
    )
    if (request !== serial) return
    const merged = more ? [...items.value, ...page.items] : page.items
    items.value = [...new Map(merged.map((item) => [item.id, item])).values()]
    cursor.value = page.nextCursor ?? undefined
    expandedCount.value = targetCount
    retryMore.value = false
  } catch (cause) {
    if (request === serial && !controller?.signal.aborted) {
      error.value = errorMessage(cause)
      if (axios.isAxiosError(cause) && [401, 403].includes(cause.response?.status ?? 0)) {
        items.value = []
        cursor.value = undefined
        expandedCount.value = expandSize
      }
    }
  } finally {
    if (request === serial) loading.value = false
  }
}
function moveToStart() {
  timelineStart.value?.focus({ preventScroll: true })
  window.scrollTo({
    top: 0,
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
  })
}
async function expandMore() {
  if (loading.value || markingRead.value || !hasMore.value) return
  if (expandedCount.value < items.value.length) {
    expandedCount.value += expandSize
    error.value = ''
    retryMore.value = false
  } else await load(true)
}
async function show(id: number) {
  const request = ++detailSerial
  clearTimeout(detailTimer)
  detailController?.abort()
  detailController = new AbortController()
  detailId.value = id
  detailLoading.value = true
  detailLoadingVisible.value = false
  detailError.value = ''
  selected.value = undefined
  detailTimer = setTimeout(() => {
    if (request === detailSerial && detailLoading.value) detailLoadingVisible.value = true
  }, 180)
  try {
    const current = await api.announcement(id, detailController.signal)
    if (request !== detailSerial) return
    // 正文加载到此结束，已读写入不占用正文加载状态。
    clearTimeout(detailTimer)
    detailLoading.value = false
    detailLoadingVisible.value = false
    selected.value = current
    if (current.read) return
    try {
      const result = await api.readAnnouncement(current.id, current.revision)
      if (disposed || !result.markedIds.includes(current.id)) return
      if (request === detailSerial) selected.value = { ...current, read: true }
      items.value = items.value.map((row) =>
        row.id === current.id && row.revision === current.revision ? { ...row, read: true } : row,
      )
      notice.markRead(current.id, current.revision)
      void notice.load()
    } catch (cause) {
      if (request === detailSerial)
        detailError.value = '内容已打开，但已读状态还没有保存。' + errorMessage(cause)
    }
  } catch (cause) {
    if (request === detailSerial) detailError.value = errorMessage(cause)
  } finally {
    if (request === detailSerial) {
      clearTimeout(detailTimer)
      detailLoading.value = false
      detailLoadingVisible.value = false
    }
  }
}
async function readAll() {
  if (loading.value || markingRead.value) return
  const request = serial
  const loaded = visibleItems.value
    .filter((row) => !row.read)
    .map((row) => ({ id: row.id, revision: row.revision }))
  if (!loaded.length) return
  markingRead.value = true
  try {
    for (let offset = 0; offset < loaded.length; offset += 80) {
      if (request !== serial) return
      const batch = loaded.slice(offset, offset + 80)
      const result = await api.readAnnouncements(batch)
      if (request !== serial) return
      items.value = items.value.map((row) =>
        result.markedIds.includes(row.id) &&
        batch.some((sent) => sent.id === row.id && sent.revision === row.revision)
          ? { ...row, read: true }
          : row,
      )
    }
  } catch (cause) {
    if (request === serial) error.value = errorMessage(cause)
  } finally {
    markingRead.value = false
    void notice.load()
  }
}
function close() {
  detailSerial++
  clearTimeout(detailTimer)
  detailController?.abort()
  selected.value = undefined
  detailId.value = undefined
  detailError.value = ''
  detailLoading.value = false
  detailLoadingVisible.value = false
  if (route.query.announcement)
    void router.replace({ query: { ...route.query, announcement: undefined } })
}
watch([kind, order], () => void load(), { immediate: true })
watch(
  () => route.query.announcement,
  (value) => {
    const id = Number(value)
    if (Number.isSafeInteger(id) && id > 0) void show(id)
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  disposed = true
  serial++
  detailSerial++
  controller?.abort()
  detailController?.abort()
  clearTimeout(detailTimer)
  observer?.disconnect()
  if (typeof window !== 'undefined') {
    window.removeEventListener('scroll', checkContinuation)
    window.removeEventListener('resize', checkContinuation)
    window.cancelAnimationFrame(scrollFrame)
  }
})
</script>

<template>
  <section class="announcement-timeline" aria-label="系统公告时间线" :aria-busy="loading">
    <div class="announcement-toolbar">
      <div role="group" aria-label="公告类型" class="notice-kind-filter">
        <button
          type="button"
          :aria-pressed="kind === 'all'"
          :class="{ selected: kind === 'all' }"
          @click="kind = 'all'"
        >
          全部</button
        ><button
          type="button"
          :aria-pressed="kind === 'UPDATE'"
          :class="{ selected: kind === 'UPDATE' }"
          @click="kind = 'UPDATE'"
        >
          功能更新</button
        ><button
          type="button"
          :aria-pressed="kind === 'NOTICE'"
          :class="{ selected: kind === 'NOTICE' }"
          @click="kind = 'NOTICE'"
        >
          站点通知
        </button>
      </div>
      <div class="announcement-order" role="group" aria-label="公告排序">
        <button
          type="button"
          :aria-pressed="order === 'oldest'"
          :class="{ selected: order === 'oldest' }"
          @click="order = 'oldest'"
        >
          从最早开始
        </button>
        <button
          type="button"
          :aria-pressed="order === 'newest'"
          :class="{ selected: order === 'newest' }"
          @click="order = 'newest'"
        >
          最新在前
        </button>
      </div>
    </div>
    <div ref="timelineStart" class="announcement-list-heading" tabindex="-1">
      <p>沿着时间，看看之间的变化。向下滑动，接着读。</p>
      <button
        v-if="visibleItems.some((item) => !item.read)"
        type="button"
        class="text-link"
        :disabled="loading || markingRead"
        @click="readAll"
      >
        {{ markingRead ? '正在标记…' : '已展开标为已读' }}
      </button>
    </div>
    <div v-if="error && !retryMore" class="notice-load-error">
      <p class="error-text" role="alert">{{ error }}</p>
      <button type="button" class="button" :disabled="loading" @click="load(retryMore)">
        重新加载公告
      </button>
    </div>
    <ListPlaceholder v-if="loading && !items.length" />
    <div v-if="!loading && !error && !items.length" class="announcement-empty">
      <Megaphone :size="32" />
      <h2>还没有公告</h2>
      <p>站点的新功能与通知会在这里公布。</p>
    </div>
    <ol v-if="groups.length" class="announcement-days" aria-label="按日期排列的站点更新">
      <li
        v-for="group in groups"
        :key="group.date"
        class="announcement-day"
        :data-announcement-date="group.date"
      >
        <header class="announcement-day-date">
          <h2>
            <time :datetime="group.date">{{ fullDate(group.date) }}</time>
          </h2>
          <span>{{ group.entries.length }} 项更新</span>
        </header>
        <ol class="announcement-day-entries" :aria-label="fullDate(group.date) + '的更新'">
          <li v-for="item in group.entries" :key="item.id">
            <article
              class="announcement-entry"
              :class="{ unread: !item.read && item.requiresAttention !== false }"
              :data-announcement-id="item.id"
            >
              <div class="announcement-entry-meta">
                <span>{{ item.kind === 'UPDATE' ? '功能更新' : '站点通知' }}</span>
                <span v-if="!item.read && item.requiresAttention !== false" class="announcement-unread">未读</span>
                <span v-else-if="!item.read" class="announcement-read">更新记录</span>
                <span v-else class="announcement-read"><Check :size="12" />已读</span>
              </div>
              <h3>
                <button type="button" @click="show(item.id)">{{ item.title }}</button>
              </h3>
              <p>{{ item.summary || item.body.slice(0, 150) }}</p>
              <button
                type="button"
                class="text-link announcement-entry-open"
                :aria-label="'阅读全文：' + item.title"
                @click="show(item.id)"
              >
                阅读全文 <span aria-hidden="true">→</span>
              </button>
            </article>
          </li>
        </ol>
      </li>
    </ol>
    <div
      v-if="visibleItems.length"
      ref="continuation"
      class="announcement-continuation"
      role="region"
      aria-label="继续浏览公告"
    >
      <div v-if="error && retryMore" class="notice-load-error">
        <p class="error-text" role="alert">{{ error }}</p>
        <button type="button" class="button" :disabled="loading" @click="load(true)">
          重试展开更新
        </button>
      </div>
      <p v-else-if="hasMore" class="announcement-auto-load" role="status">
        <LoaderCircle v-if="loading" :size="17" class="spinner" />
        {{ loading ? '正在读取更多更新…' : '继续下滑，加载更多更新' }}
      </p>
      <p v-else class="announcement-end">已读到这段时间的全部更新</p>
      <p aria-live="polite" aria-atomic="true" class="announcement-progress">
        已展开 {{ visibleItems.length }} 项 · {{ visibleDates }}
      </p>
    </div>
    <button
      v-if="showBackToTop"
      type="button"
      class="announcement-back-top"
      aria-label="返回顶部"
      @click="moveToStart"
    >
      <ArrowUp :size="21" aria-hidden="true" />
    </button>
    <BaseModal
      :open="!!selected || detailLoadingVisible || !!detailError"
      title="站点公告"
      class="announcement-detail"
      @close="close"
    >
      <div :aria-busy="detailLoadingVisible" v-if="detailLoadingVisible && !selected" class="announcement-loading" role="status">
        <span class="announcement-loading-mark"><Megaphone :size="25" /></span>
        <span>正在打开公告…</span>
        <div class="announcement-loading-lines" aria-hidden="true"><i /><i /><i /></div>
      </div>
      <article v-else-if="selected" class="announcement-reader" :aria-label="selected.title">
        <header class="announcement-reader-heading">
          <div class="announcement-reader-topline">
            <span class="announcement-detail-kind">
              <Sparkles v-if="selected.kind === 'UPDATE'" :size="16" /><Megaphone
                v-else
                :size="16"
              />
              {{ selected.kind === 'UPDATE' ? '功能更新' : '站点通知' }}
            </span>
            <span v-if="selected.historical" class="history-label">历史更新补录</span>
          </div>
          <h3>{{ selected.title }}</h3>
          <p v-if="selected.summary" class="announcement-reader-summary">{{ selected.summary }}</p>
          <div class="announcement-reader-date">
            <CalendarDays :size="15" aria-hidden="true" />
            <span>功能 / 公告日期</span
            ><time :datetime="selected.occurredOn">{{ fullDate(selected.occurredOn) }}</time>
          </div>
        </header>
        <div class="announcement-reader-body">
          <template v-for="(block, index) in bodyBlocks" :key="index">
            <ul v-if="block.kind === 'list'">
              <li v-for="(line, lineIndex) in block.lines" :key="lineIndex">{{ line }}</li>
            </ul>
            <p v-else>{{ block.lines.join('\n') }}</p>
          </template>
        </div>
        <RouterLink v-if="selected.helpArticle" :to="'/help/' + selected.helpArticle.slug" class="announcement-help-link"><span>相关操作说明</span><strong>{{ selected.helpArticle.title }}</strong><span>打开帮助文档 →</span></RouterLink>
        <aside v-if="selected.historical" class="announcement-reader-history">
          <CalendarDays :size="17" aria-hidden="true" />
          <div>
            <strong>把之前的变化，也记下来</strong>
            <p>这是一条历史更新补录，事情发生日期与实际发布时间分别保留。</p>
          </div>
        </aside>
        <footer class="announcement-reader-footer">
          <span
            >实际发布时间：<time :datetime="selected.publishedAt">{{
              fullDate(selected.publishedAt)
            }}</time></span
          >
          <span v-if="selected.read" class="announcement-reader-read"
            ><Check :size="14" />已读</span
          >
        </footer>
        <p v-if="detailError" class="error-text announcement-read-error" role="alert">
          {{ detailError }}
        </p>
      </article>
      <div v-else-if="detailError" class="announcement-reader-error">
        <Megaphone :size="28" />
        <h3>这条公告暂时没打开</h3>
        <p class="error-text" role="alert">{{ detailError }}</p>
        <button v-if="detailId" type="button" class="button" @click="show(detailId)">
          重新打开公告
        </button>
      </div>
    </BaseModal>
  </section>
</template>

<style scoped>
.announcement-help-link{display:grid;gap:7px;margin:20px 0;padding:17px;border:1px solid var(--theme-line);border-radius:12px;background:var(--theme-surface-soft);overflow-wrap:anywhere;min-height:44px}.announcement-help-link span{font-size:12px;color:var(--theme-ink)}.announcement-help-link strong{font-size:15px;color:var(--theme-ink)}
</style>
