<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  CircleAlert,
  ClipboardList,
  HardDrive,
  History,
  LoaderCircle,
  Megaphone,
  RefreshCw,
  ShieldCheck,
  Users,
} from '@lucide/vue'
import { useAuthStore } from '../stores/auth'
import { useAdminDashboard } from '../composables/useAdminDashboard'
import { adminTime } from '../lib/admin-dashboard'
import { auditActions, operationBytes } from '../lib/site-operations'
import { fullDate } from '../lib/format'
import FilterSelect from './FilterSelect.vue'

const auth = useAuthStore()
const {
  overview,
  storage,
  errors,
  publications,
  audits,
  denied,
  refresh,
  loadOverview,
  loadStorage,
  loadErrors,
  loadPublications,
  loadAudits,
} = useAdminDashboard(() => auth.user?.id)
const tab = ref<'errors' | 'publications' | 'audits'>('errors')
const refreshing = computed(() =>
  [overview, storage, errors, publications, audits].some((state) => state.loading),
)
const quota = computed(() => storage.data?.capacitySource === 'SITE_QUOTA')
const percent = computed(() => {
  const data = storage.data
  if (!data || data.capacityBytes <= 0) return 0
  return Math.min(100, Math.max(0, (data.usedBytes / data.capacityBytes) * 100))
})
const number = (value?: number) => (value == null ? '—' : value.toLocaleString('zh-CN'))
const categories: Record<string, string> = {
  API: '接口错误',
  UPLOAD: '上传失败',
  MAIL: '邮件投递失败',
}
const statuses: Record<string, string> = { PUBLISHED: '已发布', WITHDRAWN: '已撤回', DRAFT: '草稿' }
const publicationActions = [
  'ANNOUNCEMENT_PUBLISH',
  'ANNOUNCEMENT_WITHDRAW',
  'ANNOUNCEMENT_HISTORY_IMPORT',
]
const auditOptions = [
  { value: '', label: '全部操作' },
  ...Object.entries(auditActions).map(([value, label]) => ({ value, label })),
]
</script>

<template>
  <section class="admin-dashboard" aria-label="后台运行概览">
    <div class="dashboard-heading">
      <div>
        <h2>运行概览</h2>
        <p>查看站点规模、文件用量和最近的管理记录。</p>
      </div>
      <button v-if="!denied" type="button" class="button" :disabled="refreshing" @click="refresh">
        <RefreshCw :size="16" :class="{ spinner: refreshing }" />{{
          refreshing ? '正在刷新…' : '刷新概览'
        }}
      </button>
    </div>
    <p v-if="denied" class="error-text dashboard-denied" role="alert">
      管理权限已失效，运行数据已清除。请刷新页面确认当前账号权限。
    </p>
    <template v-else>
      <div v-if="overview.error" class="dashboard-load-error" role="alert">
        <span>站点数量暂未更新：{{ overview.error }}</span>
        <button
          type="button"
          class="button button-small"
          :disabled="overview.loading"
          @click="loadOverview"
        >
          重试统计
        </button>
      </div>
      <div class="dashboard-metrics" :aria-busy="overview.loading">
        <article class="paper-panel dashboard-metric" data-admin-metric="accounts">
          <span class="dashboard-metric-label"><Users :size="17" />账号数量</span>
          <strong>{{ number(overview.data?.accounts) }}</strong
          ><small>当前注册账号总数</small>
        </article>
        <article class="paper-panel dashboard-metric" data-admin-metric="circles">
          <span class="dashboard-metric-label"><Users :size="17" />圈子数量</span>
          <strong>{{ number(overview.data?.circles) }}</strong>
          <small v-if="overview.data"
            >正常 {{ number(overview.data.activeCircles) }} · 归档
            {{ number(overview.data.archivedCircles) }}</small
          >
          <small v-else>包含正常与归档圈子</small>
        </article>
        <article class="paper-panel dashboard-metric" data-admin-metric="pending">
          <span class="dashboard-metric-label"><ClipboardList :size="17" />待处理申请</span>
          <strong>{{ number(overview.data?.pendingRequests) }}</strong
          ><small>全站有效入圈申请，由各圈管理员审核</small>
        </article>
        <article class="paper-panel dashboard-metric" data-admin-metric="announcements">
          <span class="dashboard-metric-label"><Megaphone :size="17" />已发布公告</span>
          <strong>{{ number(overview.data?.publishedAnnouncements) }}</strong>
          <small v-if="overview.data"
            >草稿 {{ number(overview.data.draftAnnouncements) }} · 已撤回
            {{ number(overview.data.withdrawnAnnouncements) }}</small
          >
          <small v-else>站点公告当前发布数量</small>
        </article>
      </div>
      <p class="dashboard-measured" role="status">
        {{
          overview.loading
            ? '正在读取站点数量…'
            : overview.data
              ? '数量统计于 ' + adminTime(overview.data.measuredAt)
              : '站点数量暂不可用'
        }}
      </p>
      <section
        class="paper-panel dashboard-storage"
        aria-label="存储空间使用量"
        :aria-busy="storage.loading"
      >
        <div class="dashboard-section-heading">
          <h3><HardDrive :size="18" />存储空间使用量</h3>
          <button
            type="button"
            class="icon-button"
            aria-label="刷新存储用量"
            :disabled="storage.loading"
            @click="loadStorage"
          >
            <RefreshCw :size="16" />
          </button>
        </div>
        <div v-if="storage.error" class="dashboard-load-error" role="alert">
          <span>{{ storage.error }}</span
          ><button
            type="button"
            class="button button-small"
            :disabled="storage.loading"
            @click="loadStorage"
          >
            重试存储统计
          </button>
        </div>
        <template v-if="storage.data">
          <div class="dashboard-storage-total">
            <strong>{{ operationBytes(storage.data.usedBytes) }}</strong
            ><span>私有文件已用</span>
          </div>
          <div v-if="quota" class="dashboard-capacity">
            <progress :value="percent" max="100" aria-label="站点存储配额使用比例" />
            <span
              >站点配额 {{ operationBytes(storage.data.capacityBytes) }} · 可继续使用
              {{ operationBytes(storage.data.remainingBytes) }}</span
            >
            <span v-if="storage.data.usedBytes >= storage.data.capacityBytes" class="error-text"
              >文件用量已达到站点配额，请及时清理或扩容。</span
            >
          </div>
          <p v-else class="dashboard-disk">
            未设站点配额 · 所在磁盘容量 {{ operationBytes(storage.data.capacityBytes) }} · 磁盘可用
            {{ operationBytes(storage.data.remainingBytes) }}
          </p>
          <dl class="dashboard-storage-details">
            <div>
              <dt>图片</dt>
              <dd>
                {{ operationBytes(storage.data.imageBytes)
                }}<small>{{ number(storage.data.imageCount) }} 个文件</small>
              </dd>
            </div>
            <div>
              <dt>附件</dt>
              <dd>
                {{ operationBytes(storage.data.attachmentBytes)
                }}<small>{{ number(storage.data.attachmentCount) }} 个文件</small>
              </dd>
            </div>
            <div>
              <dt>其他文件</dt>
              <dd>{{ operationBytes(storage.data.otherBytes) }}<small>含缩略图和语音等</small></dd>
            </div>
          </dl>
          <p class="dashboard-measured">
            媒体目录实际用量，含历史版本；不含数据库与运维备份。测量于
            {{ adminTime(storage.data.measuredAt) }}
          </p>
        </template>
        <p v-else class="dashboard-empty" role="status">
          {{ storage.loading ? '正在测量文件用量…' : '存储用量暂不可用' }}
        </p>
      </section>
      <section class="paper-panel dashboard-records" aria-label="站点运行记录">
        <div class="dashboard-tabs" role="group" aria-label="运行记录分类">
          <button type="button" :aria-pressed="tab === 'errors'" @click="tab = 'errors'">
            <CircleAlert :size="17" />最近错误
          </button>
          <button
            type="button"
            :aria-pressed="tab === 'publications'"
            @click="tab = 'publications'"
          >
            <Megaphone :size="17" />公告发布记录
          </button>
          <button type="button" :aria-pressed="tab === 'audits'" @click="tab = 'audits'">
            <History :size="17" />管理员操作审计
          </button>
        </div>
        <div v-if="tab === 'errors'" class="dashboard-record-body" aria-label="最近错误列表">
          <div class="dashboard-section-heading">
            <div>
              <h3>最近错误列表</h3>
              <p>保留最近 30 天的接口、上传与邮件故障。</p>
            </div>
            <FilterSelect
              v-model="errors.filter"
              label="错误分类"
              :options="[
                { value: '', label: '全部错误' },
                ...Object.entries(categories).map(([value, label]) => ({ value, label })),
              ]"
            />
          </div>
          <div v-if="errors.error" class="dashboard-load-error" role="alert">
            <span>{{ errors.error }}</span
            ><button
              type="button"
              class="button button-small"
              :disabled="errors.loading"
              @click="loadErrors(errors.retryMore)"
            >
              重试错误列表
            </button>
          </div>
          <ul v-if="errors.items.length" class="dashboard-list">
            <li v-for="item in errors.items" :key="item.id">
              <div class="dashboard-event-line">
                <strong>{{ categories[item.category] || item.category }}</strong
                ><code>{{ item.code }}</code
                ><time :datetime="item.createdAt">{{ adminTime(item.createdAt) }}</time>
              </div>
              <p class="dashboard-route">{{ item.route || '后台投递或未匹配接口' }}</p>
              <small>请求编号：{{ item.requestId || '未提供' }}</small>
            </li>
          </ul>
          <p v-else-if="!errors.loading && !errors.error && errors.loaded" class="dashboard-empty">
            此分类最近 30 天没有错误记录。
          </p>
          <p v-if="errors.loading" class="dashboard-loading" role="status">
            <LoaderCircle :size="17" class="spinner" />正在读取错误记录…
          </p>
          <button
            v-if="errors.nextCursor"
            type="button"
            class="button dashboard-more"
            :disabled="errors.loading"
            @click="loadErrors(true)"
          >
            加载更多错误
          </button>
        </div>
        <div
          v-else-if="tab === 'publications'"
          class="dashboard-record-body"
          aria-label="公告发布事件"
        >
          <div class="dashboard-section-heading">
            <div>
              <h3>公告发布记录</h3>
              <p>按真实操作时间排列；标题和状态显示公告当前值。</p>
            </div>
            <FilterSelect
              v-model="publications.filter"
              label="公告事件类型"
              :options="[
                { value: '', label: '全部发布事件' },
                ...publicationActions.map((value) => ({
                  value,
                  label: auditActions[value] || value,
                })),
              ]"
            />
          </div>
          <div v-if="publications.error" class="dashboard-load-error" role="alert">
            <span>{{ publications.error }}</span
            ><button
              type="button"
              class="button button-small"
              :disabled="publications.loading"
              @click="loadPublications(publications.retryMore)"
            >
              重试公告记录
            </button>
          </div>
          <ul v-if="publications.items.length" class="dashboard-list">
            <li v-for="item in publications.items" :key="item.id">
              <div class="dashboard-event-line">
                <strong>{{ auditActions[item.action] || item.action }}</strong
                ><time :datetime="item.createdAt">{{ adminTime(item.createdAt) }}</time>
              </div>
              <h4>{{ item.title || '原公告已不可用' }}</h4>
              <p>
                {{ item.actorName || '管理员' }} #{{ item.actorId
                }}<template v-if="item.announcementId"> · 公告 #{{ item.announcementId }}</template
                ><template v-if="item.currentStatus">
                  · 当前{{ statuses[item.currentStatus] || item.currentStatus }}</template
                >
              </p>
              <small v-if="item.occurredOn"
                >公告功能日期 {{ fullDate(item.occurredOn)
                }}<template v-if="item.historical"> · 历史补录</template></small
              >
            </li>
          </ul>
          <p
            v-else-if="!publications.loading && !publications.error && publications.loaded"
            class="dashboard-empty"
          >
            还没有此类公告发布记录。
          </p>
          <p v-if="publications.loading" class="dashboard-loading" role="status">
            <LoaderCircle :size="17" class="spinner" />正在读取公告记录…
          </p>
          <button
            v-if="publications.nextCursor"
            type="button"
            class="button dashboard-more"
            :disabled="publications.loading"
            @click="loadPublications(true)"
          >
            加载更多公告记录
          </button>
        </div>
        <div v-else class="dashboard-record-body" aria-label="管理员审计列表">
          <div class="dashboard-section-heading">
            <div>
              <h3><ShieldCheck :size="18" />管理员操作审计</h3>
              <p>追踪公告、邮件开关、反馈处理与运维操作。</p>
            </div>
            <FilterSelect v-model="audits.filter" label="审计操作类型" :options="auditOptions" />
          </div>
          <div v-if="audits.error" class="dashboard-load-error" role="alert">
            <span>{{ audits.error }}</span
            ><button
              type="button"
              class="button button-small"
              :disabled="audits.loading"
              @click="loadAudits(audits.retryMore)"
            >
              重试操作审计
            </button>
          </div>
          <ul v-if="audits.items.length" class="dashboard-list">
            <li v-for="item in audits.items" :key="item.id">
              <div class="dashboard-event-line">
                <strong>{{ auditActions[item.action] || item.action }}</strong
                ><time :datetime="item.createdAt">{{ adminTime(item.createdAt) }}</time>
              </div>
              <p>{{ item.actorName || '管理员' }} #{{ item.actorId }} · 审计 #{{ item.id }}</p>
              <small v-if="item.announcementId">目标公告 #{{ item.announcementId }}</small>
              <small v-else-if="item.targetId"
                >{{ item.action.startsWith('FEEDBACK_') ? '目标反馈' : '目标作业' }} #{{
                  item.targetId
                }}</small
              >
              <small v-else>站点配置或已删除的目标</small>
            </li>
          </ul>
          <p v-else-if="!audits.loading && !audits.error && audits.loaded" class="dashboard-empty">
            还没有此类管理员操作记录。
          </p>
          <p v-if="audits.loading" class="dashboard-loading" role="status">
            <LoaderCircle :size="17" class="spinner" />正在读取操作审计…
          </p>
          <button
            v-if="audits.nextCursor"
            type="button"
            class="button dashboard-more"
            :disabled="audits.loading"
            @click="loadAudits(true)"
          >
            加载更多审计
          </button>
        </div>
      </section>
    </template>
  </section>
</template>

<style scoped>
.admin-dashboard {
  margin: 24px 0 32px;
  min-width: 0;
}
.dashboard-heading,
.dashboard-section-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
}
.dashboard-heading {
  margin-bottom: 18px;
}
.dashboard-heading h2 {
  font-size: 22px;
  margin: 0 0 5px;
}
.dashboard-heading p,
.dashboard-section-heading p {
  margin: 4px 0 0;
  color: var(--theme-muted);
  font-size: 13px;
  line-height: 1.65;
}
.dashboard-metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}
.dashboard-metric {
  padding: 18px 16px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
}
.dashboard-metric-label {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 13px;
  color: var(--theme-ink);
}
.dashboard-metric strong {
  font-size: 30px;
  line-height: 1.3;
  margin: 12px 0 8px;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.dashboard-metric small {
  color: var(--theme-muted);
  font-size: 12px;
  line-height: 1.6;
}
.dashboard-measured {
  color: var(--theme-muted);
  font-size: 12px;
  line-height: 1.7;
  margin: 10px 0 18px;
}
.dashboard-storage {
  padding: 22px;
  margin-bottom: 20px;
}
.dashboard-section-heading h3 {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-size: 17px;
}
.dashboard-storage-total {
  display: flex;
  gap: 12px;
  align-items: baseline;
  margin: 15px 0 10px;
  flex-wrap: wrap;
}
.dashboard-storage-total strong {
  font-size: 28px;
}
.dashboard-storage-total span,
.dashboard-disk,
.dashboard-capacity {
  font-size: 13px;
  color: var(--theme-muted);
  line-height: 1.7;
}
.dashboard-capacity {
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.dashboard-capacity progress {
  display: block;
  width: 100%;
  height: 9px;
  accent-color: var(--theme-focus);
  border-radius: 6px;
}
.dashboard-storage-details {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin: 20px 0 12px;
  gap: 12px;
}
.dashboard-storage-details dt {
  font-size: 12px;
  color: var(--theme-muted);
  margin-bottom: 6px;
}
.dashboard-storage-details dd {
  font-size: 16px;
  margin: 0;
  overflow-wrap: anywhere;
}
.dashboard-storage-details small {
  display: block;
  font-size: 12px;
  color: var(--theme-muted);
  margin-top: 3px;
}
.dashboard-storage .dashboard-measured {
  margin-bottom: 0;
}
.dashboard-records {
  padding: 0;
  overflow: clip;
}
.dashboard-tabs {
  display: flex;
  gap: 5px;
  padding: 10px;
  border-bottom: 1px solid var(--theme-line);
  flex-wrap: wrap;
}
.dashboard-tabs button {
  min-height: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding: 10px 12px;
  border-radius: 9px;
  color: var(--theme-muted);
  font-size: 13px;
}
.dashboard-tabs button[aria-pressed='true'] {
  background: var(--theme-surface-soft);
  color: var(--theme-ink);
  font-weight: 600;
}
.dashboard-record-body {
  padding: 22px;
  min-width: 0;
}
.dashboard-record-body .dashboard-section-heading {
  align-items: flex-start;
  margin-bottom: 10px;
}
.dashboard-list {
  list-style: none;
  padding: 0;
  margin: 0;
}
.dashboard-list li {
  padding: 16px 0;
  border-bottom: 1px solid var(--theme-line);
  overflow-wrap: anywhere;
  min-width: 0;
}
.dashboard-list li:last-child {
  border-bottom: 0;
}
.dashboard-event-line {
  display: flex;
  align-items: center;
  gap: 8px 12px;
  flex-wrap: wrap;
  font-size: 13px;
}
.dashboard-event-line time {
  color: var(--theme-muted);
  font-size: 12px;
  margin-left: auto;
}
.dashboard-event-line code {
  padding: 2px 5px;
  background: var(--theme-surface-soft);
  border-radius: 4px;
  font-size: 12px;
}
.dashboard-list h4 {
  margin: 9px 0 5px;
  font-size: 15px;
  line-height: 1.6;
}
.dashboard-list p {
  font-size: 13px;
  margin: 8px 0 5px;
  line-height: 1.7;
}
.dashboard-list small {
  font-size: 12px;
  color: var(--theme-muted);
  line-height: 1.7;
}
.dashboard-route {
  font-family: ui-monospace, monospace;
}
.dashboard-more {
  margin-top: 14px;
  min-height: 44px;
}
.dashboard-empty {
  padding: 24px 0;
  margin: 0;
  color: var(--theme-muted);
  font-size: 13px;
  line-height: 1.7;
}
.dashboard-loading {
  display: flex;
  gap: 8px;
  align-items: center;
  font-size: 13px;
  color: var(--theme-muted);
  padding: 12px 0;
}
.dashboard-load-error {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  padding: 12px;
  margin: 12px 0;
  background: var(--theme-danger-soft);
  border-radius: 9px;
  color: var(--theme-danger);
  font-size: 13px;
  overflow-wrap: anywhere;
}
.dashboard-load-error button,
.dashboard-heading button,
.dashboard-storage button {
  min-height: 44px;
}
.dashboard-denied {
  padding: 18px;
}
.admin-dashboard :deep(.filter-select-trigger) {
  min-height: 44px;
}
@media (max-width: 900px) {
  .dashboard-metrics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 540px) {
  .dashboard-heading {
    align-items: flex-start;
  }
  .dashboard-heading h2 {
    font-size: 20px;
  }
  .dashboard-metrics {
    gap: 9px;
  }
  .dashboard-metric {
    padding: 15px 12px;
  }
  .dashboard-metric-label {
    font-size: 12px;
    gap: 5px;
  }
  .dashboard-metric strong {
    font-size: 26px;
  }
  .dashboard-storage,
  .dashboard-record-body {
    padding: 16px 14px;
  }
  .dashboard-storage-details {
    gap: 8px;
  }
  .dashboard-storage-details dd {
    font-size: 14px;
  }
  .dashboard-tabs {
    gap: 3px;
    padding: 8px;
  }
  .dashboard-tabs button {
    flex: 1 1 120px;
    padding: 9px 7px;
  }
  .dashboard-event-line time {
    flex-basis: 100%;
    margin-left: 0;
  }
  .dashboard-record-body .dashboard-section-heading {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
