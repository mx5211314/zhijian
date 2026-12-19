<script setup lang="ts">
import { onMounted, ref } from 'vue'
import {
  ArrowLeft,
  Flag,
  LoaderCircle,
  RefreshCw,
  Shield,
  ShieldOff,
  UserRoundX,
} from '@lucide/vue'
import { api, errorMessage } from '../lib/api'
import { fullDate, relativeDate } from '../lib/format'
import { useSpaceStore } from '../stores/space'
import { useConfirmationStore } from '../stores/confirmation'
import type { ContentReport, ModerationItem, SafetyPage, UserBlock } from '../types'
import Avatar from '../components/Avatar.vue'
import PageHeader from '../components/PageHeader.vue'

const blocks = ref<UserBlock[]>([])
const reports = ref<ContentReport[]>([])
const nextReport = ref<number>()
const queue = ref<ModerationItem[]>([])
const nextQueue = ref<number>()
const canReview = ref(false)
const loading = ref(false)
const error = ref('')
const notes = ref<Record<number, string>>({})
const busyId = ref<number>()
const space = useSpaceStore()
const confirmation = useConfirmationStore()
const reasonLabel: Record<ContentReport['reason'], string> = {
  SPAM: '垃圾或误导内容',
  HARASSMENT: '骚扰或攻击',
  PRIVACY: '侵犯隐私或未经同意分享',
  OTHER: '其他',
}

function reportStatus(report: ContentReport) {
  if (report.status === 'ACTIONED') return '已隐藏处理'
  if (report.status === 'DISMISSED') return '已驳回'
  return '等待审核'
}

function reportTarget(report: ContentReport) {
  if (report.targetType === 'POST') return '一条记录'
  if (report.targetType === 'COMMENT') return '一条评论'
  return '一段朋友补充'
}

async function load(moreReports = false, moreQueue = false) {
  if (loading.value) return
  loading.value = true
  error.value = ''
  try {
    const [blockRows, capability] = await Promise.all([api.blocks(), api.moderationCapabilities()])
    blocks.value = blockRows
    if (!moreQueue) {
      const reportPage = await api.reports(moreReports ? nextReport.value : undefined)
      reports.value = moreReports ? [...reports.value, ...reportPage.items] : reportPage.items
      nextReport.value = reportPage.nextCursor
    }
    canReview.value = capability.canReview
    if (capability.canReview && !moreReports) {
      const queuePage: SafetyPage<ModerationItem> = await api.moderationReports(
        moreQueue ? nextQueue.value : undefined,
      )
      queue.value = moreQueue ? [...queue.value, ...queuePage.items] : queuePage.items
      nextQueue.value = queuePage.nextCursor
    } else if (!capability.canReview) {
      queue.value = []
      nextQueue.value = undefined
    }
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    loading.value = false
  }
}

async function unblock(block: UserBlock) {
  if (busyId.value || loading.value) return
  if (
    !(await confirmation.ask({
      title: '解除对「' + block.displayName + '」的屏蔽？',
      message: '解除后可以重新看到符合圈子权限的内容；对方的屏蔽设置不受影响。',
      confirmLabel: '解除屏蔽',
    }))
  )
    return
  if (busyId.value || loading.value) return
  busyId.value = -block.userId
  error.value = ''
  try {
    await api.unblock(block.userId)
    blocks.value = blocks.value.filter((item) => item.userId !== block.userId)
    await space.changed()
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    busyId.value = undefined
  }
}

async function decide(item: ModerationItem, action: 'HIDE' | 'DISMISS') {
  if (!canReview.value || busyId.value || loading.value) return
  const note = notes.value[item.report.id]?.trim() ?? ''
  if (!note) {
    error.value = '请先填写审核处理说明。'
    return
  }
  if (action === 'HIDE' && (!item.sourceAvailable || item.targetRevision === undefined)) {
    error.value = '原内容已删除或不可读取，只能驳回这条举报。'
    return
  }
  busyId.value = item.report.id
  error.value = ''
  try {
    await api.decideReport(item.report.id, action, note, item.targetRevision)
    queue.value = queue.value.filter((row) => row.report.id !== item.report.id)
    delete notes.value[item.report.id]
    await load()
    await space.changed()
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    busyId.value = undefined
  }
}

onMounted(() => void load())
</script>

<template>
  <section class="gallery-safety-page">
  <RouterLink to="/profile" class="workspace-back-link"><ArrowLeft :size="16" />回到我的空间</RouterLink>
  <PageHeader
    eyebrow="账号安全"
    title="社区安全"
    description="你可以管理自己屏蔽的账号，查看提交过的举报。屏蔽不会改变你们所在的圈子。"
  />
  <p v-if="error" class="error-text mb-5" role="alert">{{ error }}</p>
  <p :aria-busy="loading" v-if="loading" class="field-hint mb-5" role="status">正在读取社区安全记录…</p>

  <section class="paper-panel p-5 mb-5" aria-labelledby="blocked-title">
    <div class="section-heading">
      <h2 id="blocked-title" class="flex items-center gap-2"><Shield :size="16" />已屏蔽的账号</h2>
      <button class="text-link" :disabled="loading" @click="load()">
        <RefreshCw :size="13" />刷新
      </button>
    </div>
    <p v-if="!loading && !blocks.length" class="field-hint">你还没有屏蔽任何账号。</p>
    <div
      v-for="block in blocks"
      :key="block.userId"
      class="flex items-center gap-3 py-3 border-b border-[var(--theme-line)] last:border-0"
    >
      <Avatar
        :user="{ displayName: block.displayName, avatarColor: block.avatarColor }"
        :size="34"
      />
      <div class="flex-1 min-w-0">
        <p class="text-sm text-[var(--theme-ink)] truncate">{{ block.displayName }}</p>
        <p class="field-hint">屏蔽于 {{ fullDate(block.createdAt) }}</p>
      </div>
      <button class="button button-small" :disabled="!!busyId || loading" @click="unblock(block)">
        <LoaderCircle v-if="busyId === -block.userId" class="spinner" :size="13" />
        <ShieldOff v-else :size="13" />解除屏蔽
      </button>
    </div>
  </section>

  <section class="paper-panel p-5 mb-5" aria-labelledby="reports-title">
    <div class="section-heading">
      <h2 id="reports-title" class="flex items-center gap-2"><Flag :size="16" />我的举报</h2>
    </div>
    <p v-if="!loading && !reports.length" class="field-hint">还没有举报记录。</p>
    <article
      v-for="report in reports"
      :key="report.id"
      class="py-4 border-b border-[var(--theme-line)] last:border-0"
    >
      <div class="flex flex-wrap items-center gap-2 text-sm">
        <span class="text-[var(--theme-ink)]">{{ reportTarget(report) }}</span>
        <span class="post-tag">{{ reportStatus(report) }}</span>
        <span class="field-hint ml-auto">{{ relativeDate(report.createdAt) }}</span>
      </div>
      <p class="text-xs text-[var(--theme-muted)] mt-2">
        原因：{{ reasonLabel[report.reason]
        }}<span v-if="report.details"> · {{ report.details }}</span>
      </p>
      <p v-if="report.reviewNote" class="field-hint mt-2">处理说明：{{ report.reviewNote }}</p>
    </article>
    <button
      v-if="nextReport"
      class="button w-full mt-3"
      :disabled="loading"
      @click="load(true, false)"
    >
      查看更多举报
    </button>
  </section>

  <section v-if="canReview" class="paper-panel p-5" aria-labelledby="queue-title">
    <div class="section-heading">
      <h2 id="queue-title" class="flex items-center gap-2"><UserRoundX :size="16" />审核队列</h2>
    </div>
    <p class="field-hint mb-4">
      圈内举报需要原圈子权限；公开分享只展示作者确认过的公开内容。隐藏后，正文和照片均不可继续读取。
    </p>
    <p v-if="!loading && !queue.length" class="field-hint">目前没有待处理举报。</p>
    <article v-for="item in queue" :key="item.report.id" class="py-4 border-t border-[var(--theme-line)]">
      <div class="flex flex-wrap gap-2 items-center text-xs text-[var(--theme-muted)]">
        <span>{{ item.circleName }}</span
        ><span>·</span><span>{{ reportTarget(item.report) }}</span>
        <span class="ml-auto">{{ relativeDate(item.report.createdAt) }}</span>
      </div>
      <div class="rounded-lg bg-[var(--theme-surface-soft)] p-3 mt-3">
        <p class="text-xs text-[var(--theme-muted)]">举报原因：{{ reasonLabel[item.report.reason] }}</p>
        <p v-if="item.report.details" class="text-xs text-[var(--theme-muted)] mt-2">
          说明：{{ item.report.details }}
        </p>
      </div>
      <blockquote
        class="border-l-2 border-[var(--theme-line)] pl-3 mt-3 text-sm text-[var(--theme-ink)] whitespace-pre-wrap wrap-anywhere"
      >
        <p v-if="item.title" class="font-medium mb-1">{{ item.title }}</p>
        <p>{{ item.body }}</p>
      </blockquote>
      <div v-if="item.images.length" class="detail-photos mt-3">
        <a
          v-for="(image, index) in item.images"
          :key="image.id"
          :href="image.url"
          target="_blank"
          rel="noopener noreferrer"
          :aria-label="'查看被举报内容的照片 ' + (index + 1)"
        >
          <img
            :src="image.url"
            alt=""
            loading="lazy"
            class="w-full max-h-44 object-contain rounded-md"
          />
        </a>
      </div>
      <label class="field mt-3">
        <span class="field-label">处理说明（必填）</span>
        <textarea v-model="notes[item.report.id]" class="input !min-h-20" maxlength="500" />
      </label>
      <p v-if="!item.sourceAvailable" class="field-hint mt-2">
        原内容已删除或不可读取，只能驳回举报。
      </p>
      <div class="flex flex-wrap justify-end gap-2 mt-3">
        <button
          class="button button-small"
          :disabled="!!busyId || loading"
          @click="decide(item, 'DISMISS')"
        >
          驳回举报
        </button>
        <button
          class="button button-primary button-small"
          :disabled="!!busyId || loading || !item.sourceAvailable"
          @click="decide(item, 'HIDE')"
        >
          隐藏内容
        </button>
      </div>
    </article>
    <button
      v-if="nextQueue"
      class="button w-full mt-3"
      :disabled="loading"
      @click="load(false, true)"
    >
      查看更多审核记录
    </button>
  </section>
  </section>
</template>
