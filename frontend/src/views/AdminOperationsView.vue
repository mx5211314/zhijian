<script setup lang="ts">
import AppSelect from '../components/AppSelect.vue'
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import {
  ArrowLeft,
  Archive,
  CircleAlert,
  DatabaseBackup,
  HardDrive,
  History,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  Wrench,
} from '@lucide/vue'
import { isAxiosError } from 'axios'
import { errorMessage } from '../lib/api'
import {
  auditActions,
  maintenanceModes,
  operationBytes,
  operationStates,
  siteOperations,
  type Maintenance,
  type OperationAudit,
  type OperationBackup,
  type OperationFault,
  type OperationsOverview,
} from '../lib/site-operations'
import { useConfirmationStore } from '../stores/confirmation'
import MonitoringPanel from '../components/MonitoringPanel.vue'
import PageHeader from '../components/PageHeader.vue'
const confirmation = useConfirmationStore()
const overview = ref<OperationsOverview>(),
  loading = ref(false),
  busy = ref(false),
  error = ref(''),
  success = ref(''),
  denied = ref(false)
const tab = ref<'backups' | 'drills' | 'faults' | 'audits'>('backups')
const form = reactive<Omit<Maintenance, 'updatedAt'>>({
  enabled: false,
  mode: 'READ_ONLY',
  message: '网站正在维护，请稍后再试。',
  retentionDays: 30,
  revision: 0,
})
const dirty = ref(false),
  stale = ref(false),
  faults = ref<OperationFault[]>([]),
  audits = ref<OperationAudit[]>([]),
  faultCursor = ref<number>(),
  auditCursor = ref<number>(),
  faultCategory = ref(''),
  auditAction = ref('')
const faultLoading = ref(false),
  auditLoading = ref(false),
  faultError = ref(''),
  auditError = ref('')
let disposed = false,
  loadSerial = 0,
  faultSerial = 0,
  auditSerial = 0,
  timer: ReturnType<typeof setInterval> | undefined
const working = computed(() => busy.value || overview.value?.busy === true)
const canBackup = computed(
  () =>
    overview.value?.maintenance.enabled &&
    overview.value.maintenance.mode !== 'PAUSE_UPLOADS' &&
    !working.value,
)
const percent = computed(() => {
  const s = overview.value?.storage
  return s && s.capacitySource === 'SITE_QUOTA' && s.capacityBytes > 0
    ? Math.min(100, (s.usedBytes / s.capacityBytes) * 100)
    : undefined
})
const categories: Record<string, string> = {
  API: '接口异常',
  UPLOAD: '上传失败',
  MAIL: '邮件投递失败',
}
function date(value?: string) {
  return value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
}
function state(value: string) {
  return operationStates[value] ?? value
}
function showFaultCategory(key: string) {
  faultCategory.value = key.toUpperCase()
  selectTab('faults')
}
function revoke(cause: unknown) {
  if (!isAxiosError(cause) || ![401, 403].includes(cause.response?.status ?? 0)) return
  denied.value = true
  loadSerial++
  faultSerial++
  auditSerial++
  overview.value = undefined
  audits.value = []
  faults.value = []
  success.value = ''
  clearInterval(timer)
}
async function load(explicit = false) {
  if (loading.value || disposed || denied.value || (!explicit && document.hidden)) return
  const serial = ++loadSerial
  loading.value = true
  if (explicit) error.value = ''
  try {
    const result = await siteOperations.overview()
    if (disposed || serial !== loadSerial) return
    overview.value = result
    if (!dirty.value) {
      Object.assign(form, result.maintenance)
      stale.value = false
    } else if (form.revision !== result.maintenance.revision) stale.value = true
  } catch (cause) {
    if (!disposed && serial === loadSerial) {
      error.value = errorMessage(cause)
      revoke(cause)
    }
  } finally {
    if (!disposed && serial === loadSerial) loading.value = false
  }
}
function resetForm() {
  if (overview.value) Object.assign(form, overview.value.maintenance)
  dirty.value = false
  stale.value = false
}
async function save() {
  if (busy.value || stale.value || !dirty.value) return
  if (
    !form.message.trim() ||
    form.message.trim().length > 500 ||
    !Number.isInteger(form.retentionDays) ||
    form.retentionDays < 1 ||
    form.retentionDays > 365
  ) {
    error.value = '请填写 1–500 字的维护提示，保留期限为 1–365 天的整数。'
    return
  }
  if (
    !(await confirmation.ask({
      title: form.enabled ? '保存网站维护设置？' : '结束网站维护？',
      message: form.enabled
        ? `维护策略：${maintenanceModes[form.mode]}。现有用户将在下一次请求受到限制，站长后台保留访问。`
        : '普通用户将恢复正常使用。请确认维护工作已完成。',
      confirmLabel: '确认保存',
    }))
  )
    return
  busy.value = true
  error.value = ''
  success.value = ''
  try {
    const result = await siteOperations.maintenance({ ...form, message: form.message.trim() })
    if (disposed) return
    Object.assign(form, result)
    dirty.value = false
    stale.value = false
    if (overview.value) overview.value.maintenance = result
    success.value = '维护设置与备份保留期限已保存。'
    window.dispatchEvent(new Event('between:maintenance-updated'))
    void loadAudits()
  } catch (cause) {
    if (!disposed) {
      error.value = errorMessage(cause)
      revoke(cause)
      if (isAxiosError(cause) && cause.response?.status === 409) stale.value = true
    }
  } finally {
    if (!disposed) busy.value = false
  }
}
async function execute(action: 'backup' | 'verify' | 'drill', backup?: OperationBackup) {
  if (working.value || denied.value) return
  const config =
    action === 'backup'
      ? {
          title: '创建数据库与私有文件备份？',
          message:
            '将短暂冻结所有业务写入，备份数据库、图片和全部附件历史版本。完成后会自动校验，维护模式保持当前设置。',
          confirmLabel: '创建完整备份',
        }
      : action === 'drill'
        ? {
            title: '恢复到隔离环境并验证？',
            message:
              '使用所选备份创建独立 H2 数据库和文件目录，核对数据摘要、外键与全部文件。此演练验证数据可恢复性；MySQL 上线切换仍需独立演练。',
            confirmLabel: '开始隔离演练',
          }
        : {
            title: '重新校验这份备份？',
            message: '完整读取清单和每个条目，核对大小与 SHA-256。耗时随备份大小增加。',
            confirmLabel: '开始校验',
          }
  if (!(await confirmation.ask(config))) return
  busy.value = true
  error.value = ''
  success.value = ''
  try {
    if (action === 'backup') await siteOperations.backup()
    else if (action === 'verify' && backup) await siteOperations.verify(backup.id)
    else if (backup) await siteOperations.drill(backup.id)
    if (disposed) return
    success.value = '作业已进入队列，页面会自动更新执行结果。'
    if (action === 'drill') tab.value = 'drills'
    await load(true)
    await loadAudits()
  } catch (cause) {
    if (!disposed) {
      error.value = errorMessage(cause)
      revoke(cause)
    }
  } finally {
    if (!disposed) busy.value = false
  }
}
async function loadFaults(more = false) {
  const serial = ++faultSerial
  faultLoading.value = true
  faultError.value = ''
  try {
    const page = await siteOperations.faults(
      more ? faultCursor.value : undefined,
      faultCategory.value,
    )
    if (disposed || serial !== faultSerial) return
    faults.value = [
      ...new Map(
        (more ? [...faults.value, ...page.items] : page.items).map((row) => [row.id, row]),
      ).values(),
    ]
    faultCursor.value = page.nextCursor ?? undefined
  } catch (cause) {
    if (!disposed && serial === faultSerial) {
      faultError.value = errorMessage(cause)
      revoke(cause)
    }
  } finally {
    if (!disposed && serial === faultSerial) faultLoading.value = false
  }
}
async function loadAudits(more = false) {
  const serial = ++auditSerial
  auditLoading.value = true
  auditError.value = ''
  try {
    const page = await siteOperations.audits(
      more ? auditCursor.value : undefined,
      auditAction.value,
    )
    if (disposed || serial !== auditSerial) return
    audits.value = [
      ...new Map(
        (more ? [...audits.value, ...page.items] : page.items).map((row) => [row.id, row]),
      ).values(),
    ]
    auditCursor.value = page.nextCursor ?? undefined
  } catch (cause) {
    if (!disposed && serial === auditSerial) {
      auditError.value = errorMessage(cause)
      revoke(cause)
    }
  } finally {
    if (!disposed && serial === auditSerial) auditLoading.value = false
  }
}
function selectTab(value: typeof tab.value) {
  tab.value = value
  if (value === 'faults') void loadFaults()
  if (value === 'audits') void loadAudits()
}
onMounted(() => {
  void load(true)
  timer = setInterval(() => void load(), 5000)
})
onBeforeUnmount(() => {
  disposed = true
  loadSerial++
  faultSerial++
  auditSerial++
  clearInterval(timer)
})
</script>

<template>
  <div class="operations-page">
    <RouterLink to="/admin" class="text-link mb-5"><ArrowLeft :size="15" />回到站点管理</RouterLink>
    <PageHeader class="operations-heading" eyebrow="站点管理" title="站长运维面板" description="检查容量、保管备份，及时发现问题。">
      <template #actions>
      <button class="button" type="button" :disabled="loading || denied" @click="load(true)">
        <RefreshCw :size="15" :class="{ 'animate-spin': loading }" />刷新数据
      </button>
      </template>
    </PageHeader>
    <p v-if="denied" class="operations-error" role="alert">
      当前账号没有站点运维权限，管理数据已清空。
    </p>
    <p v-else-if="error" class="operations-error" role="alert">
      {{ error }}
      <button v-if="!overview" type="button" class="text-link" @click="load(true)">重新加载</button>
    </p>
    <p v-if="success && !denied" class="operations-success" role="status">{{ success }}</p>
    <p :aria-busy="loading" v-if="loading && !overview && !denied" class="operations-empty" role="status">
      <LoaderCircle :size="18" class="animate-spin" />正在读取站点状态…
    </p>
    <template v-if="overview && !denied">
      <MonitoringPanel />
      <section class="operations-metrics" aria-label="存储与故障概览">
        <article class="paper-panel operations-metric">
          <HardDrive :size="20" />
          <h2>私有文件用量</h2>
          <strong>{{ operationBytes(overview.storage.usedBytes) }}</strong>
          <p>
            图片 {{ overview.storage.imageCount }} 张 ·
            {{ operationBytes(overview.storage.imageBytes) }}
          </p>
          <p>
            附件 {{ overview.storage.attachmentCount }} 份 ·
            {{ operationBytes(overview.storage.attachmentBytes)
            }}<span v-if="overview.storage.otherBytes">
              · 其他 {{ operationBytes(overview.storage.otherBytes) }}</span
            >
          </p>
          <progress
            v-if="percent !== undefined"
            :value="percent"
            max="100"
            aria-label="已使用站点配额比例"
          /><small>统计于 {{ date(overview.storage.measuredAt) }}</small>
        </article>
        <article class="paper-panel operations-metric">
          <Archive :size="20" />
          <h2>剩余可用容量</h2>
          <strong>{{ operationBytes(overview.storage.remainingBytes) }}</strong>
          <p>
            {{
              overview.storage.capacitySource === 'SITE_QUOTA'
                ? '站点配额与磁盘可用空间的较小值'
                : '私有文件所在磁盘的可用空间'
            }}
          </p>
          <p>
            {{ overview.storage.capacitySource === 'SITE_QUOTA' ? '站点配额' : '磁盘总容量' }}
            {{ operationBytes(overview.storage.capacityBytes) }}
          </p>
          <small>磁盘可能与其他程序共享；不代表本站独占容量。</small>
        </article>
        <article class="paper-panel operations-metric">
          <CircleAlert :size="20" />
          <h2>近 7 天故障</h2>
          <strong
            >{{ overview.faults.api + overview.faults.upload + overview.faults.mail }}
            <span>次分类事件</span></strong
          >
          <div class="operations-fault-counts">
            <button
              v-for="[key, count] in Object.entries(overview.faults).filter(
                ([key]) => key !== 'since',
              )"
              :key="key"
              type="button"
              @click="showFaultCategory(key)"
            >
              {{ categories[key.toUpperCase()] }} <b>{{ count }}</b>
            </button>
          </div>
          <small>同一次上传的 5xx 会同时计入接口与上传。</small>
        </article>
      </section>
      <section class="paper-panel operations-maintenance" aria-labelledby="maintenance-title">
        <div class="operations-section-title">
          <div>
            <h2 id="maintenance-title"><Wrench :size="18" />维护模式</h2>
            <p>
              当前：{{
                overview.maintenance.enabled
                  ? maintenanceModes[overview.maintenance.mode]
                  : '正常运行'
              }}。站长保留后台访问。
            </p>
          </div>
          <span class="operations-badge" :class="{ warning: overview.maintenance.enabled }">{{
            overview.maintenance.enabled ? '维护中' : '正常运行'
          }}</span>
        </div>
        <form :aria-busy="busy" @submit.prevent="save" @input="dirty = true" @change="dirty = true">
          <div class="operations-form-grid">
            <label class="operations-toggle"
              ><input v-model="form.enabled" type="checkbox" />启用维护模式</label
            ><label
              >维护期间允许的操作<AppSelect v-model="form.mode" class="input">
                <option v-for="(label, value) in maintenanceModes" :key="value" :value="value">
                  {{ label }}
                </option>
              </AppSelect></label
            ><label
              >新备份及演练保留天数<input
                v-model.number="form.retentionDays"
                class="input"
                type="number"
                min="1"
                max="365"
                required
              /><small>1–365 天，已有备份到期日保持原值。</small></label
            ><label class="operations-message-field"
              >给访问者的维护提示<textarea
                v-model="form.message"
                class="input"
                rows="2"
                maxlength="500"
                required
              />
            </label>
          </div>
          <p v-if="stale" class="operations-error" role="alert">
            配置已被其他管理员更新，请先载入最新配置。
          </p>
          <div class="operations-actions">
            <button
              type="submit"
              class="button button-primary"
              :disabled="
                busy ||
                !dirty ||
                stale ||
                (overview.busy && (!form.enabled || form.mode === 'PAUSE_UPLOADS'))
              "
            >
              保存维护设置</button
            ><button v-if="dirty || stale" class="button" type="button" @click="resetForm">
              载入最新配置</button
            ><span v-if="overview.busy" class="operations-hint"
              ><LoaderCircle :size="14" class="animate-spin" />运维作业运行中，请等待完成。</span
            >
          </div>
        </form>
      </section>
      <section class="paper-panel operations-records" aria-label="备份与运维记录">
        <nav class="operations-tabs" aria-label="运维记录分类">
          <button
            v-for="entry in [
              ['backups', '备份管理'],
              ['drills', '恢复演练'],
              ['faults', '故障明细'],
              ['audits', '操作追踪'],
            ] as const"
            :key="entry[0]"
            type="button"
            :class="{ selected: tab === entry[0] }"
            :aria-pressed="tab === entry[0]"
            @click="selectTab(entry[0])"
          >
            {{ entry[1] }}
          </button>
        </nav>
        <div v-if="tab === 'backups'" class="operations-record-content">
          <div class="operations-section-title">
            <div>
              <h2><DatabaseBackup :size="18" />完整备份</h2>
              <p>覆盖数据库、图片和附件历史版本。列表展示最近 50 次。</p>
            </div>
            <button
              type="button"
              class="button button-primary"
              :disabled="!canBackup"
              @click="execute('backup')"
            >
              创建完整备份
            </button>
          </div>
          <p
            v-if="!overview.maintenance.enabled || overview.maintenance.mode === 'PAUSE_UPLOADS'"
            class="operations-callout"
          >
            请先保存「只读浏览」或「暂停普通访问」维护设置，再创建备份。
          </p>
          <p v-if="!overview.backups.length" class="operations-empty">
            还没有备份。创建后可查看执行结果、到期时间和校验状态。
          </p>
          <ul v-else class="operations-list">
            <li v-for="backup in overview.backups" :key="backup.id">
              <div class="operations-record-top">
                <strong>{{ date(backup.createdAt) }}</strong
                ><span
                  class="operations-badge"
                  :class="{
                    danger: backup.status === 'FAILED' || backup.verification === 'FAILED',
                  }"
                  >{{ state(backup.status) }} · {{ state(backup.verification) }}</span
                >
              </div>
              <p>{{ backup.result || '等待执行结果…' }}</p>
              <dl>
                <div>
                  <dt>备份编号</dt>
                  <dd class="operations-id">{{ backup.id }}</dd>
                </div>
                <div>
                  <dt>完成时间</dt>
                  <dd>{{ date(backup.completedAt) }}</dd>
                </div>
                <div>
                  <dt>保留至</dt>
                  <dd>{{ date(backup.expiresAt) }}</dd>
                </div>
                <div>
                  <dt>上次校验</dt>
                  <dd>{{ date(backup.verifiedAt) }}</dd>
                </div>
                <div>
                  <dt>归档大小 / 数据量</dt>
                  <dd>
                    {{ operationBytes(backup.bytes) }} · {{ backup.tableCount }} 表 /
                    {{ backup.rowCount }} 行 / {{ backup.fileCount }} 文件
                  </dd>
                </div>
              </dl>
              <div v-if="backup.status === 'SUCCEEDED'" class="operations-actions">
                <button
                  type="button"
                  class="button"
                  :disabled="working || new Date(backup.expiresAt).getTime() <= Date.now()"
                  @click="execute('verify', backup)"
                >
                  <ShieldCheck :size="15" />重新校验</button
                ><button
                  type="button"
                  class="button"
                  :disabled="
                    working ||
                    backup.verification !== 'PASSED' ||
                    new Date(backup.expiresAt).getTime() <= Date.now()
                  "
                  @click="execute('drill', backup)"
                >
                  恢复到隔离环境
                </button>
              </div>
            </li>
          </ul>
        </div>
        <div v-else-if="tab === 'drills'" class="operations-record-content">
          <h2><DatabaseBackup :size="18" />隔离恢复验证</h2>
          <p class="operations-callout">
            从「备份管理」选择校验通过的备份发起。独立 H2 数据库与文件目录不会替换现有网站；生产
            MySQL 切换仍需独立演练。
          </p>
          <p v-if="!overview.drills.length" class="operations-empty">暂无恢复演练记录。</p>
          <ul v-else class="operations-list">
            <li v-for="drill in overview.drills" :key="drill.id">
              <div class="operations-record-top">
                <strong>{{ date(drill.createdAt) }}</strong
                ><span class="operations-badge" :class="{ danger: drill.status === 'FAILED' }">{{
                  state(drill.status)
                }}</span>
              </div>
              <p>{{ drill.result || '等待隔离环境验证…' }}</p>
              <dl>
                <div>
                  <dt>演练编号</dt>
                  <dd class="operations-id">{{ drill.id }}</dd>
                </div>
                <div>
                  <dt>来源备份</dt>
                  <dd class="operations-id">{{ drill.backupId }}</dd>
                </div>
                <div>
                  <dt>验证数据</dt>
                  <dd>
                    {{ drill.tableCount }} 表 / {{ drill.rowCount }} 行 / {{ drill.fileCount }} 文件
                  </dd>
                </div>
                <div>
                  <dt>完成时间</dt>
                  <dd>{{ date(drill.completedAt) }}</dd>
                </div>
                <div>
                  <dt>隔离环境保留至</dt>
                  <dd>{{ date(drill.expiresAt) }}</dd>
                </div>
              </dl>
            </li>
          </ul>
        </div>
        <div v-else-if="tab === 'faults'" class="operations-record-content">
          <div class="operations-section-title">
            <div>
              <h2><CircleAlert :size="18" />故障明细</h2>
              <p>保存最近 30 天的脱敏事件，不回填旧日志。</p>
            </div>
            <label class="operations-filter"
              >故障分类<AppSelect v-model="faultCategory" class="input" @change="loadFaults()">
                <option value="">全部分类</option>
                <option v-for="(label, value) in categories" :key="value" :value="value">
                  {{ label }}
                </option>
              </AppSelect></label
            >
          </div>
          <p v-if="faultError" class="operations-error" role="alert">
            {{ faultError }}
            <button type="button" class="text-link" @click="loadFaults()">重试</button>
          </p>
          <p v-else-if="!faultLoading && !faults.length" class="operations-empty">
            暂无符合条件的故障记录。
          </p>
          <ul v-else class="operations-list">
            <li v-for="fault in faults" :key="fault.id">
              <div class="operations-record-top">
                <strong
                  >{{ categories[fault.category] || fault.category }} · {{ fault.code }}</strong
                ><time>{{ date(fault.createdAt) }}</time>
              </div>
              <p v-if="fault.route">
                接口：<code>{{ fault.route }}</code>
              </p>
              <p v-if="fault.requestId">
                请求编号：<code>{{ fault.requestId }}</code>
              </p>
            </li>
          </ul>
          <div class="operations-actions">
            <button
              v-if="faultCursor"
              class="button"
              type="button"
              :disabled="faultLoading"
              @click="loadFaults(true)"
            >
              {{ faultLoading ? '正在加载…' : '加载更多故障' }}</button
            ><span :aria-busy="faultLoading" v-if="faultLoading" role="status">正在读取故障记录…</span>
          </div>
        </div>
        <div v-else class="operations-record-content">
          <div class="operations-section-title">
            <div>
              <h2><History :size="18" />管理员操作追踪</h2>
              <p>记录账号编号、时间与动作，敏感配置和正文不入轨迹。</p>
            </div>
            <label class="operations-filter"
              >操作类型<AppSelect v-model="auditAction" class="input" @change="loadAudits()">
                <option value="">全部操作</option>
                <option v-for="(label, value) in auditActions" :key="value" :value="value">
                  {{ label }}
                </option>
              </AppSelect></label
            >
          </div>
          <p v-if="auditError" class="operations-error" role="alert">
            {{ auditError }}
            <button class="text-link" type="button" @click="loadAudits()">重试</button>
          </p>
          <p v-else-if="!auditLoading && !audits.length" class="operations-empty">
            暂无符合条件的管理员操作。
          </p>
          <ul v-else class="operations-list">
            <li v-for="audit in audits" :key="audit.id">
              <div class="operations-record-top">
                <strong>{{ auditActions[audit.action] || audit.action }}</strong
                ><time>{{ date(audit.createdAt) }}</time>
              </div>
              <p>
                管理员 #{{ audit.actorId }}
                <span v-if="audit.announcementId">· 公告 #{{ audit.announcementId }}</span>
                <span v-if="audit.targetId">· 目标 {{ audit.targetId }}</span> · 记录 #{{
                  audit.id
                }}
              </p>
            </li>
          </ul>
          <div class="operations-actions">
            <button
              v-if="auditCursor"
              type="button"
              class="button"
              :disabled="auditLoading"
              @click="loadAudits(true)"
            >
              {{ auditLoading ? '正在加载…' : '加载更多操作' }}</button
            ><span :aria-busy="auditLoading" v-if="auditLoading" role="status">正在读取操作记录…</span>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.operations-page {
  max-width: 1050px;
  margin: 0 auto;
  min-width: 0;
}
.operations-heading,
.operations-section-title,
.operations-record-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}
.operations-heading {
  margin-bottom: 24px;
}
.operations-heading .button {
  flex-shrink: 0;
  margin-top: 16px;
}
.operations-metrics {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
  margin-bottom: 20px;
}
.operations-metric {
  padding: 22px 20px;
  min-width: 0;
}
.operations-metric > svg {
  color: var(--accent, var(--theme-ink));
  margin-bottom: 13px;
}
.operations-metric h2 {
  font-size: 12px;
  color: var(--theme-muted);
  margin-bottom: 9px;
}
.operations-metric > strong {
  display: block;
  font-size: 27px;
  font-weight: 600;
  letter-spacing: -0.7px;
  margin-bottom: 12px;
}
.operations-metric > strong span {
  font-size: 12px;
  font-weight: 400;
  letter-spacing: 0;
}
.operations-metric p,
.operations-metric small {
  font-size: 12px;
  line-height: 1.8;
  color: var(--theme-muted);
  overflow-wrap: anywhere;
}
.operations-metric small {
  display: block;
  margin-top: 12px;
}
.operations-metric progress {
  width: 100%;
  height: 5px;
  accent-color: var(--theme-focus);
}
.operations-fault-counts {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.operations-fault-counts button {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  text-align: left;
  min-height: 27px;
}
.operations-maintenance {
  padding: 24px;
  margin-bottom: 22px;
}
.operations-section-title {
  margin-bottom: 18px;
}
.operations-section-title h2,
.operations-record-content > h2 {
  display: flex;
  gap: 8px;
  align-items: center;
  font-size: 16px;
  font-weight: 600;
}
.operations-section-title p {
  font-size: 12px;
  line-height: 1.8;
  color: var(--theme-muted);
  margin-top: 5px;
}
.operations-badge {
  display: inline-flex;
  align-items: center;
  border-radius: 99px;
  background: var(--theme-accent-soft);
  color: var(--theme-accent);
  padding: 5px 10px;
  font-size: 11px;
  white-space: nowrap;
}
.operations-badge.warning {
  background: var(--theme-warning-soft);
  color: var(--theme-warning);
}
.operations-badge.danger {
  background: var(--theme-danger-soft);
  color: var(--theme-danger);
}
.operations-form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 17px;
}
.operations-form-grid label,
.operations-filter {
  display: flex;
  flex-direction: column;
  gap: 7px;
  font-size: 12px;
  min-width: 0;
}
.operations-form-grid .input {
  width: 100%;
  max-width: 100%;
  margin: 0;
}
.operations-form-grid small {
  font-size: 12px;
  color: var(--theme-muted);
}
.operations-form-grid .operations-toggle {
  grid-column: 1/-1;
  flex-direction: row;
  align-items: center;
  gap: 10px;
  min-height: 32px;
}
.operations-toggle input {
  accent-color: var(--theme-focus);
  width: 16px;
  height: 16px;
}
.operations-message-field {
  grid-column: 1/-1;
}
.operations-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-top: 16px;
}
.operations-hint {
  display: inline-flex;
  gap: 7px;
  align-items: center;
  font-size: 12px;
  color: var(--theme-muted);
}
.operations-tabs {
  display: flex;
  overflow-x: auto;
  border-bottom: 1px solid var(--line, var(--theme-line));
  padding: 0 18px;
}
.operations-tabs button {
  padding: 17px 14px;
  white-space: nowrap;
  font-size: 13px;
  min-height: 48px;
  border-bottom: 2px solid transparent;
}
.operations-tabs button.selected {
  color: var(--accent, var(--theme-accent));
  font-weight: 600;
  border-bottom-color: var(--accent, var(--theme-accent-line));
}
.operations-record-content {
  padding: 24px;
  min-width: 0;
}
.operations-callout {
  padding: 12px 14px;
  background: var(--theme-surface-soft);
  color: var(--theme-warning);
  border-radius: 8px;
  font-size: 12px;
  line-height: 1.8;
  margin: 15px 0;
}
.operations-empty {
  padding: 30px 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: var(--theme-muted);
  font-size: 13px;
  line-height: 1.9;
  text-align: center;
}
.operations-list {
  padding: 0;
  margin: 0;
  list-style: none;
}
.operations-list > li {
  padding: 19px 0;
  border-bottom: 1px solid var(--line, var(--theme-line));
  min-width: 0;
  overflow-wrap: anywhere;
}
.operations-list > li:last-child {
  border-bottom: 0;
}
.operations-record-top {
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.operations-record-top strong {
  font-size: 13px;
}
.operations-record-top time {
  font-size: 12px;
  color: var(--theme-muted);
}
.operations-list li > p {
  font-size: 12px;
  line-height: 1.8;
  margin-top: 9px;
  color: var(--theme-muted);
}
.operations-list dl {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 11px 18px;
  margin-top: 14px;
}
.operations-list dt {
  font-size: 12px;
  color: var(--theme-muted);
  margin-bottom: 3px;
}
.operations-list dd {
  font-size: 12px;
}
.operations-id {
  font-family: monospace;
  font-size: 12px !important;
  overflow-wrap: anywhere;
}
.operations-error,
.operations-success {
  border-radius: 8px;
  padding: 12px 16px;
  font-size: 13px;
  line-height: 1.8;
  margin: 14px 0;
  overflow-wrap: anywhere;
}
.operations-error {
  background: var(--theme-danger-soft);
  color: var(--theme-danger);
}
.operations-success {
  background: var(--theme-surface-soft);
  color: var(--theme-ink);
}
.operations-filter {
  max-width: 230px;
  flex-shrink: 0;
}
.operations-page button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.operations-page button:focus-visible {
  outline: 2px solid var(--theme-focus);
  outline-offset: 3px;
}
.operations-record-content code {
  font-size: 12px;
  overflow-wrap: anywhere;
}
.operations-records {
  overflow: hidden;
}
@media (max-width: 850px) {
  .operations-metrics {
    grid-template-columns: 1fr 1fr;
  }
  .operations-metric:last-child {
    grid-column: 1/-1;
  }
  .operations-fault-counts {
    flex-direction: row;
    flex-wrap: wrap;
    gap: 18px;
  }
  .operations-fault-counts button {
    gap: 15px;
  }
}
@media (max-width: 520px) {
  .operations-heading {
    gap: 8px;
    flex-wrap: wrap;
  }
  .operations-heading .button {
    margin-top: 0;
  }
  .operations-metrics {
    grid-template-columns: 1fr;
    gap: 10px;
  }
  .operations-metric {
    padding: 17px;
  }
  .operations-metric:last-child {
    grid-column: auto;
  }
  .operations-metric > strong {
    font-size: 26px;
  }
  .operations-maintenance,
  .operations-record-content {
    padding: 18px 15px;
  }
  .operations-form-grid {
    grid-template-columns: 1fr;
  }
  .operations-section-title {
    flex-wrap: wrap;
    gap: 12px;
  }
  .operations-filter {
    max-width: none;
    width: 100%;
    flex-shrink: 1;
  }
  .operations-tabs {
    padding: 0 4px;
  }
  .operations-tabs button {
    padding: 15px 11px;
    font-size: 12px;
  }
  .operations-list dl {
    grid-template-columns: 1fr;
  }
  .operations-record-top .operations-badge {
    white-space: normal;
  }
  .operations-actions .button-primary,
  .operations-actions .button {
    min-height: 40px;
  }
}
</style>
