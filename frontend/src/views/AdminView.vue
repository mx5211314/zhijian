<script setup lang="ts">
import PageHeader from '../components/PageHeader.vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import axios from 'axios'
import { useRoute, useRouter } from 'vue-router'
import {
  ArrowLeft,
  FilePenLine,
  LoaderCircle,
  Mail,
  Megaphone,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  History,
} from '@lucide/vue'
import { api, errorMessage } from '../lib/api'
import FilterSelect from '../components/FilterSelect.vue'
import { fullDate } from '../lib/format'
import { useNoticeStore } from '../stores/notice'
import { useConfirmationStore } from '../stores/confirmation'
import { useSpaceStore } from '../stores/space'
import type { AdminAnnouncement } from '../types'
import AnnouncementEditorModal from '../components/AnnouncementEditorModal.vue'
import AdminMailPanel from '../components/AdminMailPanel.vue'
import AdminDashboardPanel from '../components/AdminDashboardPanel.vue'
import ListContinuation from '../components/ListContinuation.vue'
import BackToTop from '../components/BackToTop.vue'
import historyEntries from '../../../docs/announcement-history.json'

const route = useRoute(),
  router = useRouter(),
  notice = useNoticeStore(),
  confirmation = useConfirmationStore(),
  space = useSpaceStore()
const section = computed(() => (route.query.section === 'mail' ? 'mail' : 'announcements'))
const status = ref('all'),
  items = ref<AdminAnnouncement[]>([]),
  cursor = ref<number>(),
  loading = ref(false),
  error = ref(''),
  retryMore = ref(false)
const canManage = ref(false),
  checked = ref(false),
  editorOpen = ref(false),
  editing = ref<AdminAnnouncement>(),
  busyId = ref<number>()
let serial = 0
const visitedCursors = new Set<number>()
const statusLabels = { DRAFT: '草稿', PUBLISHED: '已发布', WITHDRAWN: '已撤回' }
const importing = ref(false)
const historyLoading = ref(false),
  historyError = ref(''),
  historySummary = ref<{ existing: number; pending: number; unpublished: number }>()
let historySerial = 0
async function checkHistory() {
  const request = ++historySerial
  historyLoading.value = true
  historyError.value = ''
  historySummary.value = undefined
  try {
    const sources = new Map<string, AdminAnnouncement>()
    const visited = new Set<number>()
    let next: number | undefined
    do {
      const page = await api.adminAnnouncements('all', next)
      if (request !== historySerial) return
      for (const item of page.items) if (item.sourceKey) sources.set(item.sourceKey, item)
      next = page.nextCursor ?? undefined
      if (next && visited.has(next)) throw new Error('历史核对的分页位置重复，请重新核对。')
      if (next) visited.add(next)
    } while (next)
    const existing = historyEntries.flatMap((entry) => sources.get(entry.sourceKey) ?? [])
    historySummary.value = {
      existing: existing.length,
      pending: historyEntries.length - existing.length,
      unpublished: existing.filter((item) => item.status !== 'PUBLISHED').length,
    }
  } catch (cause) {
    if (request === historySerial) historyError.value = errorMessage(cause)
  } finally {
    if (request === historySerial) historyLoading.value = false
  }
}
watch(canManage, (allowed) => {
  if (allowed) void checkHistory()
  else {
    historySerial++
    historySummary.value = undefined
    historyLoading.value = false
  }
})
async function importHistory() {
  if (importing.value || historyLoading.value || !canManage.value) return
  if (!historySummary.value || !historySummary.value.pending) {
    await checkHistory()
    if (!historySummary.value) return
    if (!historySummary.value.pending) {
      space.message(`已核对：${historySummary.value.existing} 条历史记录均已存在，无需重复补录。`)
      return
    }
  }
  if (
    !(await confirmation.ask({
      title: '发布历史更新公告？',
      message: `清单共 ${historyEntries.length} 条，已有 ${historySummary.value.existing} 条，本次将补录缺少的 ${historySummary.value.pending} 条。新增记录注明历史补录，实际发布时间是本次操作；已有记录保留内容和发布状态。`,
      confirmLabel: '发布历史更新',
      cancelLabel: '先不发布',
    }))
  )
    return
  importing.value = true
  error.value = ''
  try {
    const result = await api.importAnnouncementHistory(
      historyEntries as { sourceKey: string; content: import('../types').AnnouncementContent }[],
    )
    space.message(
      result.imported
        ? `已补录 ${result.imported} 条；已有 ${result.skipped} 条保持原样。`
        : `没有新增：这 ${result.skipped} 条历史记录已存在，无需重复补录。`,
    )
    void notice.load()
    await load()
    await checkHistory()
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    importing.value = false
  }
}
async function load(more = false) {
  if (
    more &&
    (loading.value || !cursor.value || section.value !== 'announcements' || !canManage.value)
  )
    return
  const request = ++serial
  const requestedCursor = more ? cursor.value : undefined
  if (!more) {
    cursor.value = undefined
    visitedCursors.clear()
  }
  loading.value = true
  error.value = ''
  retryMore.value = more
  try {
    const capability = await api.adminCapabilities()
    if (request !== serial) return
    checked.value = true
    canManage.value = capability.canManage
    if (!capability.canManage) {
      items.value = []
      return
    }
    const page = await api.adminAnnouncements(status.value, requestedCursor)
    if (request !== serial) return
    const merged = more ? [...items.value, ...page.items] : page.items
    items.value = [...new Map(merged.map((item) => [item.id, item])).values()]
    if (requestedCursor !== undefined) visitedCursors.add(requestedCursor)
    cursor.value = page.nextCursor ?? undefined
    if (cursor.value && visitedCursors.has(cursor.value)) {
      cursor.value = undefined
      throw new Error('公告列表的分页位置重复，请刷新列表后重试。')
    }
    retryMore.value = false
  } catch (cause) {
    if (request === serial) {
      error.value = errorMessage(cause)
      if (axios.isAxiosError(cause) && [401, 403].includes(cause.response?.status ?? 0)) {
        canManage.value = false
        checked.value = true
        items.value = []
        editorOpen.value = false
      }
    }
  } finally {
    if (request === serial) loading.value = false
  }
}
watch(
  status,
  () => {
    items.value = []
    cursor.value = undefined
    void load()
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  serial++
  historySerial++
})
function create() {
  editing.value = undefined
  editorOpen.value = true
}
function edit(item: AdminAnnouncement) {
  editing.value = item
  editorOpen.value = true
}
async function saved(item: AdminAnnouncement) {
  editorOpen.value = false
  items.value = items.value.some((row) => row.id === item.id)
    ? items.value.map((row) => (row.id === item.id ? item : row))
    : [item, ...items.value]
  space.message('公告已保存。')
  void notice.load()
  await load()
}
async function action(item: AdminAnnouncement, type: 'publish' | 'withdraw' | 'delete') {
  if (busyId.value) return
  const config =
    type === 'publish'
      ? {
          title: '发布这条公告？',
          message: '所有登录用户都能看到这条纯文本公告。请确认内容和日期准确。',
          confirmLabel: '确认发布',
        }
      : type === 'withdraw'
        ? {
            title: '撤回这条公告？',
            message: '用户将无法继续看到这条公告，管理端保留历史。',
            confirmLabel: '撤回公告',
            tone: 'danger' as const,
          }
        : {
            title: '删除未发布草稿？',
            message: '草稿没有向用户发布，删除后无法恢复。',
            confirmLabel: '删除草稿',
            tone: 'danger' as const,
          }
  if (!(await confirmation.ask(config))) return
  busyId.value = item.id
  error.value = ''
  try {
    if (type === 'delete') {
      await api.deleteAnnouncementDraft(item.id, item.revision)
      items.value = items.value.filter((row) => row.id !== item.id)
    } else {
      const updated =
        type === 'publish'
          ? await api.publishAnnouncement(item.id, item.revision)
          : await api.withdrawAnnouncement(item.id, item.revision)
      items.value = items.value.map((row) => (row.id === updated.id ? updated : row))
    }
    void notice.load()
    space.message(
      type === 'publish' ? '公告已发布。' : type === 'withdraw' ? '公告已撤回。' : '草稿已删除。',
    )
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    busyId.value = undefined
  }
}
</script>
<template>
  <div class="admin-view">
    <RouterLink to="/profile" class="workspace-back-link"
      ><ArrowLeft :size="16" />回到我的空间</RouterLink
    >
    <PageHeader class="admin-header" eyebrow="管理工作台" title="站点管理" description="站点运行、公告发布和管理记录，都在这里查看。">
      <template #actions><span class="admin-permission"><ShieldCheck :size="15" />仅管理员</span></template>
    </PageHeader>
    <AdminDashboardPanel v-if="canManage" />
    <RouterLink v-if="canManage" to="/admin/help" class="paper-panel admin-feedback-entry"><span><strong>帮助文档管理</strong><small>维护常见问题、操作说明，并关联到功能公告</small></span><ArrowLeft :size="17" class="admin-feedback-entry-icon" /></RouterLink>
    <RouterLink v-if="canManage" to="/admin/feedback" class="paper-panel admin-feedback-entry">
      <span
        ><strong>意见反馈跟进</strong><small>查看用户遇到的问题，回复并更新处理进度</small></span
      >
      <ArrowLeft :size="17" class="admin-feedback-entry-icon" />
    </RouterLink>
    <RouterLink v-if="canManage" to="/admin/operations" class="paper-panel admin-feedback-entry">
      <span
        ><strong>站长运维面板</strong
        ><small>存储用量、完整备份、故障概览、维护模式与隔离恢复演练</small></span
      >
      <ArrowLeft :size="17" class="admin-feedback-entry-icon" />
    </RouterLink>
    <p v-if="checked && !canManage" class="error-text" role="alert">
      当前账号没有站点管理权限，不会显示任何管理数据。
    </p>
    <template v-else
      ><nav class="admin-navigation" aria-label="管理模块">
        <button
          type="button"
          :class="{ selected: section === 'announcements' }"
          :aria-pressed="section === 'announcements'"
          @click="router.replace({ query: { section: 'announcements' } })"
        >
          <Megaphone :size="18" />公告与更新</button
        ><button
          type="button"
          :class="{ selected: section === 'mail' }"
          :aria-pressed="section === 'mail'"
          @click="router.replace({ query: { section: 'mail' } })"
        >
          <Mail :size="18" />邮件服务
        </button>
      </nav>
      <AdminMailPanel v-if="section === 'mail' && canManage" />
      <section v-else class="admin-announcements" aria-label="公告管理">
        <div class="admin-history-import">
          <History :size="20" /><span
            ><strong>{{
              historySummary?.pending === 0 ? '历史更新已补齐' : '补齐功能更新时间线'
            }}</strong
            ><small
              >历史清单共 {{ historyEntries.length }} 条。<template v-if="historySummary"
                >已存在 {{ historySummary.existing }} 条，待补录
                {{ historySummary.pending }} 条。</template
              ><template v-else>{{
                historyLoading ? '正在核对已有记录…' : '尚未完成核对。'
              }}</template></small
            >
            <small v-if="historySummary?.unpublished"
              >其中
              {{ historySummary.unpublished }} 条未发布；补录不会重新发布，请在列表中处理。</small
            >
            <small v-else
              >相同来源只保留一条；重复点击不会新增，也不会改动真实发布时间。</small
            ></span
          ><button
            type="button"
            class="button"
            :disabled="importing || historyLoading || !canManage"
            @click="importHistory"
          >
            {{
              importing
                ? '正在补录…'
                : historyLoading
                  ? '正在核对…'
                  : historySummary?.pending === 0
                    ? '重新核对'
                    : historyError
                      ? '重试核对'
                      : '补录历史更新'
            }}
          </button>
        </div>
        <p v-if="historyError" class="error-text mb-4" role="alert">{{ historyError }}</p>
        <div class="admin-section-title">
          <div>
            <h2>公告与更新</h2>
            <p>草稿先预览，发布后进入用户的通知中心。</p>
          </div>
          <button
            class="button button-primary"
            type="button"
            :disabled="!canManage"
            @click="create"
          >
            <Plus :size="17" />新建公告
          </button>
        </div>
        <div class="admin-list-tools">
          <FilterSelect
            v-model="status"
            label="管理公告状态"
            :options="[
              { value: 'all', label: '全部公告' },
              { value: 'DRAFT', label: '草稿' },
              { value: 'PUBLISHED', label: '已发布' },
              { value: 'WITHDRAWN', label: '已撤回' },
            ]"
          />
          <button
            type="button"
            class="icon-button"
            aria-label="刷新公告管理列表"
            :disabled="loading"
            @click="load()"
          >
            <RefreshCw :size="17" />
          </button>
        </div>
        <div v-if="error" class="notice-load-error">
          <p class="error-text" role="alert">{{ error }}</p>
          <button type="button" class="button" :disabled="loading" @click="load(retryMore)">
            重试加载公告
          </button>
        </div>
        <p :aria-busy="loading" role="status" v-if="loading && !items.length" class="loading">
          <LoaderCircle :size="18" class="spinner" />正在读取管理列表…
        </p>
        <div v-if="!loading && !error && !items.length" class="announcement-empty">
          <FilePenLine :size="34" />
          <h3>写下第一条站点消息</h3>
          <p>新增功能、体验改进和重要事项，都可以从这里发布。</p>
        </div>
        <article
          v-for="item in items"
          :key="item.id"
          class="admin-announcement-row"
          :data-admin-announcement-id="item.id"
        >
          <div class="admin-announcement-meta">
            <span :class="'admin-status-' + item.status.toLowerCase()">{{
              statusLabels[item.status]
            }}</span
            ><time :datetime="item.occurredOn">{{ fullDate(item.occurredOn) }}</time
            ><span v-if="item.historical" class="history-label">历史补录</span>
          </div>
          <h3>{{ item.title }}</h3>
          <p>{{ item.summary || item.body.slice(0, 120) }}</p>
          <footer>
            <small>{{
              item.publishedAt ? '实际发布 ' + fullDate(item.publishedAt) : '尚未发布'
            }}</small>
            <div>
              <button
                type="button"
                class="button button-small"
                :disabled="!!busyId"
                @click="edit(item)"
              >
                编辑公告</button
              ><button
                v-if="item.status !== 'PUBLISHED'"
                type="button"
                class="button button-primary button-small"
                :disabled="!!busyId"
                @click="action(item, 'publish')"
              >
                <Send :size="13" />{{ item.status === 'WITHDRAWN' ? '重新发布' : '发布' }}</button
              ><button
                v-else
                type="button"
                class="text-link"
                :disabled="!!busyId"
                @click="action(item, 'withdraw')"
              >
                撤回</button
              ><button
                v-if="item.status === 'DRAFT'"
                type="button"
                class="text-link admin-delete"
                :disabled="!!busyId"
                @click="action(item, 'delete')"
              >
                删除草稿
              </button>
            </div>
          </footer>
        </article>
        <ListContinuation
          automatic
          :enabled="!!cursor && !error && canManage && section === 'announcements'"
          :loading="loading && !!items.length"
          @more="load(true)"
        /></section
    ></template>
    <AnnouncementEditorModal
      :open="editorOpen"
      :announcement="editing"
      @close="editorOpen = false"
      @saved="saved"
    />
    <BackToTop />
  </div>
</template>
