<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { isAxiosError } from 'axios'
import { errorMessage } from '../lib/api'
import {
  monitoring,
  monitoringMillis,
  monitoringPercent,
  type MonitoringOverview,
} from '../lib/monitoring'

const data = ref<MonitoringOverview>(),
  loading = ref(false),
  error = ref(''),
  denied = ref(false)
let disposed = false,
  timer: ReturnType<typeof setInterval> | undefined,
  controller: AbortController | undefined
const rates = computed(() =>
  data.value
    ? [
        {
          label: '图片上传失败率',
          value: data.value.imageUploads,
          note: '普通图片与物品照片上传，包含校验及限流拒绝',
        },
        {
          label: '邮件发送失败率',
          value: data.value.mail,
          note: '验证码与通知邮件；SMTP 接受不等于送达',
        },
        {
          label: '登录失败率',
          value: data.value.logins,
          note: '登录请求，包含密码、CSRF 与限流拒绝',
        },
        {
          label: '前端资源加载失败率',
          value: data.value.resources,
          note: '浏览器自报同源资源，覆盖范围受浏览器与网络影响',
        },
      ]
    : [],
)
const resourceNames: Record<string, string> = {
  SCRIPT: '脚本',
  STYLE: '样式',
  IMAGE: '图片',
  FONT: '字体',
  OTHER: '其他',
}
function date(value: string) {
  return new Date(value).toLocaleString('zh-CN', { hour12: false })
}
async function load(explicit = false) {
  if (disposed || denied.value || loading.value || (!explicit && document.hidden)) return
  loading.value = true
  controller = new AbortController()
  try {
    const result = await monitoring.overview(controller.signal)
    if (!disposed && !denied.value) {
      data.value = result
      error.value = ''
    }
  } catch (cause) {
    if (disposed) return
    error.value = errorMessage(cause)
    if (isAxiosError(cause) && [401, 403].includes(cause.response?.status ?? 0)) {
      denied.value = true
      data.value = undefined
      clearInterval(timer)
    }
  } finally {
    if (!disposed) loading.value = false
  }
}
onMounted(() => {
  void load(true)
  timer = setInterval(() => void load(), 15000)
})
onBeforeUnmount(() => {
  disposed = true
  clearInterval(timer)
  controller?.abort()
})
</script>

<template>
  <section
    class="paper-panel monitoring-panel"
    aria-labelledby="monitoring-title"
    :aria-busy="loading"
  >
    <header class="monitoring-heading">
      <div>
        <h2 id="monitoring-title">运行监控</h2>
        <p>最近 15 分钟 · 每 15 秒刷新 · 进程重启后重新采样</p>
      </div>
      <button class="button" type="button" :disabled="loading || denied" @click="load(true)">
        刷新监控
      </button>
    </header>
    <p v-if="denied" role="alert" class="monitoring-error">监控访问权限已失效，数据已清空。</p>
    <p v-else-if="error" role="alert" class="monitoring-error">
      {{ error }}<span v-if="data"> 当前显示上次成功采样，请刷新重试。</span>
    </p>
    <p v-if="loading && !data" role="status">正在读取运行监控…</p>
    <template v-if="data && !denied">
      <p class="monitoring-time">
        统计起点 {{ date(data.since) }} · 更新于 {{ date(data.measuredAt) }}
      </p>
      <div class="monitoring-grid">
        <article class="monitoring-card">
          <h3>API 响应时间</h3>
          <strong>{{ monitoringMillis(data.api.averageMillis) }}</strong>
          <p>P95 上界 {{ monitoringMillis(data.api.p95UpperBoundMillis) }}</p>
          <p>
            最大 {{ monitoringMillis(data.api.maxMillis) }} · {{ data.api.total }} 次请求 ·
            {{ data.api.failed }} 次 5xx
          </p>
          <small>后端处理耗时；排除监控、上报和健康探针</small>
        </article>
        <article v-for="row in rates" :key="row.label" class="monitoring-card">
          <h3>{{ row.label }}</h3>
          <strong :class="{ 'monitoring-warning': row.value.failed > 0 }">{{
            monitoringPercent(row.value.failureRate)
          }}</strong>
          <p>失败 {{ row.value.failed }} / 总计 {{ row.value.total }} 次</p>
          <small>{{ row.note }}</small>
        </article>
        <article class="monitoring-card">
          <h3>数据库连接池</h3>
          <template v-if="data.pool.available">
            <strong :class="{ 'monitoring-warning': (data.pool.pending ?? 0) > 0 }">{{
              monitoringPercent(data.pool.usage)
            }}</strong>
            <p>
              活跃 {{ data.pool.active }} / 上限 {{ data.pool.max }} · 空闲 {{ data.pool.idle }}
            </p>
            <p>当前总连接 {{ data.pool.total }} · 等待线程 {{ data.pool.pending }}</p>
            <small>Hikari 实时读数，使用率 = 活跃 / 上限</small>
          </template>
          <strong v-else>暂无连接池数据</strong>
        </article>
      </div>
      <p v-if="data.resourceKinds.length" class="monitoring-time">
        资源失败 / 总数：<span v-for="row in data.resourceKinds" :key="row.kind"
          >{{ resourceNames[row.kind] ?? row.kind }} {{ row.rate.failed }}/{{
            row.rate.total
          }}　</span
        >
      </p>
      <details v-if="data.routes.length" class="monitoring-routes">
        <summary>按接口查看耗时（{{ data.routes.length }} 组）</summary>
        <ul>
          <li v-for="row in data.routes" :key="row.method + row.route">
            <code>{{ row.method }} {{ row.route }}</code>
            <span
              >{{ row.latency.total }} 次 · 均值 {{ monitoringMillis(row.latency.averageMillis) }} ·
              P95 ≤ {{ monitoringMillis(row.latency.p95UpperBoundMillis) }} · 5xx
              {{ row.latency.failed }}</span
            >
          </li>
        </ul>
      </details>
      <small
        >滚动窗口按 {{ data.bucketSeconds }} 秒聚合；无样本不显示为
        0%。前端资源自报只用于趋势排查。</small
      >
    </template>
  </section>
</template>

<style scoped>
.monitoring-panel {
  margin-block: 1.5rem;
  padding: clamp(1rem, 2.5vw, 1.5rem);
  min-width: 0;
}
.monitoring-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}
.monitoring-heading h2 {
  font-weight: 700;
  font-size: 1.1rem;
}
.monitoring-heading p,
.monitoring-time,
.monitoring-card small,
.monitoring-panel > small {
  color: var(--theme-ink);
  font-size: 0.8rem;
  line-height: 1.7;
}
.monitoring-heading button {
  min-height: 44px;
}
.monitoring-time {
  margin-block: 0.75rem;
  overflow-wrap: anywhere;
}
.monitoring-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.8rem;
}
.monitoring-card {
  padding: 1rem;
  border: 1px solid var(--theme-line);
  border-radius: 0.8rem;
  min-width: 0;
  overflow-wrap: anywhere;
}
.monitoring-card h3 {
  font-size: 0.9rem;
  font-weight: 600;
}
.monitoring-card strong {
  display: block;
  font-size: 1.5rem;
  font-variant-numeric: tabular-nums;
  margin-block: 0.4rem;
}
.monitoring-card p {
  font-size: 0.82rem;
  line-height: 1.8;
}
.monitoring-warning,
.monitoring-error {
  color: var(--theme-danger);
}
.monitoring-error {
  margin-block: 1rem;
  overflow-wrap: anywhere;
}
.monitoring-routes {
  margin-block: 1rem;
}
.monitoring-routes summary {
  cursor: pointer;
  padding-block: 0.75rem;
  min-height: 44px;
}
.monitoring-routes summary:focus-visible {
  outline: 2px solid var(--theme-focus);
  outline-offset: 2px;
}
.monitoring-routes ul {
  list-style: none;
  padding: 0;
}
.monitoring-routes li {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem 1rem;
  justify-content: space-between;
  border-top: 1px solid var(--theme-line);
  padding-block: 0.65rem;
  font-size: 0.8rem;
}
.monitoring-routes code {
  overflow-wrap: anywhere;
  min-width: 0;
}
@media (max-width: 1000px) {
  .monitoring-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 560px) {
  .monitoring-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
