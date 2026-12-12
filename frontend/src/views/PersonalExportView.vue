<script setup lang="ts">
import AppSelect from '../components/AppSelect.vue'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ArrowLeft, Download, LockKeyhole } from '@lucide/vue'
import { api, errorMessage } from '../lib/api'
import { memoryBooks, type ExportConsent } from '../lib/memory-books'
import type { Circle } from '../types'
import DatePicker from '../components/DatePicker.vue'
import PageHeader from '../components/PageHeader.vue'
import '../styles/memory-books.css'

const circles = ref<Circle[]>([]),
  consents = ref<ExportConsent[]>([]),
  consentCursor = ref<number>(),
  consentLoading = ref(false)
const circle = ref(''),
  from = ref(''),
  to = ref(''),
  allDates = ref(true),
  includeUndated = ref(true)
const includeAuthorized = ref(false),
  confirmed = ref(false),
  busy = ref(false),
  loading = ref(true)
const error = ref(''),
  feedback = ref('')
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date())
const circleOptions = computed(() => [
  { value: '', label: '本人全部可读范围' },
  ...circles.value.map((c) => ({ value: String(c.id), label: c.name })),
])
let alive = true
onBeforeUnmount(() => {
  alive = false
})
function changed() {
  confirmed.value = false
  feedback.value = ''
}
function datesChanged() {
  if (!allDates.value && !from.value) {
    from.value = today.slice(0, 4) + '-01-01'
    to.value = today
  }
  changed()
}
async function load() {
  loading.value = true
  error.value = ''
  try {
    const [scope, grants] = await Promise.all([api.circles(), memoryBooks.consents()])
    if (alive) {
      circles.value = scope
      consents.value = grants.items
      consentCursor.value = grants.nextCursor
    }
  } catch (cause) {
    if (alive) error.value = errorMessage(cause)
  } finally {
    if (alive) loading.value = false
  }
}
async function download() {
  if (busy.value || !confirmed.value) return
  if (!allDates.value && (!from.value || !to.value || from.value > to.value)) {
    error.value = '请选择完整、有效的时间范围'
    return
  }
  busy.value = true
  error.value = ''
  feedback.value = ''
  try {
    const blob = await memoryBooks.export({
      circleId: circle.value ? Number(circle.value) : undefined,
      from: allDates.value ? undefined : from.value,
      to: allDates.value ? undefined : to.value,
      includeUndated: includeUndated.value,
      includeAuthorizedContributions: includeAuthorized.value,
      confirmed: true,
    })
    if (!alive) return
    const url = URL.createObjectURL(blob),
      link = document.createElement('a')
    link.href = url
    link.download = 'between-personal-data-' + today + '.zip'
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
    feedback.value = '导出包已生成并交给浏览器下载，请在下载列表中查看。'
    confirmed.value = false
  } catch (cause) {
    if (alive) error.value = errorMessage(cause)
  } finally {
    if (alive) busy.value = false
  }
}
async function moreConsents() {
  if (busy.value || consentLoading.value || !consentCursor.value) return
  consentLoading.value = true
  error.value = ''
  try {
    const page = await memoryBooks.consents(consentCursor.value)
    if (!alive) return
    const loaded = new Set(consents.value.map((source) => source.contributionId))
    consents.value.push(...page.items.filter((source) => !loaded.has(source.contributionId)))
    consentCursor.value = page.nextCursor
  } catch (cause) {
    if (alive) error.value = errorMessage(cause)
  } finally {
    if (alive) consentLoading.value = false
  }
}
async function setConsent(source: ExportConsent, allowed: boolean) {
  if (busy.value || consentLoading.value) return
  if ((allowed && !source.canGrant) || (!allowed && !source.canRevoke)) return
  busy.value = true
  error.value = ''
  feedback.value = ''
  try {
    await memoryBooks.consent(source, allowed)
    if (alive) {
      feedback.value = allowed
        ? '已单独授权主记录作者导出这条补充及其图片。'
        : '已撤回这条补充的后续导出授权。'
      const page = await memoryBooks.consents()
      if (!alive) return
      consents.value = page.items
      consentCursor.value = page.nextCursor
    }
  } catch (cause) {
    if (alive) error.value = errorMessage(cause)
  } finally {
    if (alive) busy.value = false
  }
}
onMounted(load)
</script>

<template>
  <main class="memory-workspace" :aria-busy="busy || loading">
    <PageHeader eyebrow="自己的记录，自己留好" title="个人数据导出" description="带走本人留下的文字、日期和图片，保存一份可以离线翻阅的副本。">
      <template #actions>
      <RouterLink to="/memory-books" class="button"
        ><ArrowLeft :size="16" />回顾与回忆册</RouterLink
      >
      </template>
    </PageHeader>
    <p v-if="error" class="memory-error" role="alert">
      {{ error
      }}<button class="button" :disabled="busy || loading || consentLoading" @click="load">
        重新加载
      </button>
    </p>
    <p v-if="feedback" class="memory-feedback" role="status">{{ feedback }}</p>
    <form :aria-busy="busy || loading" class="paper-panel memory-editor" @submit.prevent="download">
      <h2>选择这次要带走的内容</h2>
      <label class="memory-field"
        >导出圈子<AppSelect
          v-model="circle"
          aria-label="导出圈子"
          :disabled="busy || loading"
          @change="changed"
        >
          <option v-for="option in circleOptions" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </AppSelect></label
      >
      <label class="memory-check"
        ><input
          v-model="allDates"
          type="checkbox"
          :disabled="busy"
          @change="datesChanged"
        />全部时间</label
      >
      <div v-if="!allDates" class="memory-date-range">
        <DatePicker
          v-model="from"
          label="开始日期"
          min="1900-01-01"
          max="2100-12-31"
          :disabled="busy"
          @update:model-value="changed"
        /><DatePicker
          v-model="to"
          label="结束日期"
          min="1900-01-01"
          max="2100-12-31"
          :disabled="busy"
          @update:model-value="changed"
        />
      </div>
      <p class="memory-hint">按事情发生的日期筛选，补充沿用所属记录的发生日期。</p>
      <label class="memory-check"
        ><input
          v-model="includeUndated"
          type="checkbox"
          :disabled="busy"
          @change="changed"
        />包含未注明准确日期的本人记录与补充</label
      >
      <label class="memory-check"
        ><input
          v-model="includeAuthorized"
          type="checkbox"
          :disabled="busy"
          @change="changed"
        />包含他人已单独授权给我的补充与图片</label
      >
      <div class="memory-export-summary">
        <strong
          ><LockKeyhole
            :size="15"
            style="display: inline-block; vertical-align: middle"
          />导出内容与权限</strong
        >
        <ul>
          <li>本人主记录、本人补充、真实日期与相应图片。</li>
          <li>UTF-8 JSON、离线可读 HTML 和 photos 图片文件夹，合为 ZIP。</li>
          <li>不会导出他人主文、评论、成员名单或账号安全资料。</li>
          <li>单独授权只适用于本人记录下的补充；圈内可见或回忆册收录不会自动授权导出。</li>
          <li>
            已退圈或当前无权读取的内容不会加入导出。每次最多 500 条主记录与 500 条补充、64 MiB
            图片，超出请分范围导出。
          </li>
        </ul>
      </div>
      <label class="memory-check"
        ><input
          v-model="confirmed"
          type="checkbox"
          :disabled="busy || loading"
        />我已确认导出范围，并会妥善保管下载的个人数据</label
      >
      <button type="submit" class="button button-primary" :disabled="busy || loading || !confirmed">
        <Download :size="16" />{{ busy ? '正在打包，请稍候…' : '确认并下载 ZIP' }}
      </button>
    </form>
    <section
      class="paper-panel memory-editor"
      aria-label="我给出的导出授权"
      :aria-busy="loading || consentLoading"
    >
      <h2>我给出的导出授权</h2>
      <p>
        你在他人共同记录下写的补充，由你决定是否允许主记录作者导出。授权包含该补充的照片；修改内容后自动失效。
      </p>
      <p class="memory-hint">
        撤回只影响今后的导出，已经下载的副本无法远程删除。圈友是否收录你的回忆，与这里的导出授权相互独立。
      </p>
      <p :aria-busy="loading" v-if="loading" role="status">正在读取授权…</p>
      <p v-else-if="!consents.length" class="memory-empty">还没有需要单独授权的本人补充。</p>
      <article v-for="source in consents" :key="source.contributionId" class="memory-consent">
        <p v-if="source.available" class="memory-prose">{{ source.body }}</p>
        <p v-else class="memory-hint">来源已删除或当前无权读取，可撤回旧授权。</p>
        <p class="memory-hint">
          所属记录 #{{ source.postId }} ·
          {{ source.allowed ? '已单独授权' : source.canRevoke ? '旧授权已失效' : '未授权导出' }}
        </p>
        <button
          v-if="source.canGrant && !source.allowed"
          class="button"
          :disabled="busy || consentLoading"
          @click="setConsent(source, true)"
        >
          授权主记录作者导出此补充
        </button>
        <button
          v-if="source.canRevoke"
          class="button"
          :disabled="busy || consentLoading"
          @click="setConsent(source, false)"
        >
          撤回导出授权
        </button>
        <p v-if="source.available && !source.canGrant" class="memory-hint">
          圈子已归档，暂不能新增授权。
        </p>
      </article>
      <button
        v-if="consentCursor"
        class="button"
        :disabled="busy || loading || consentLoading"
        @click="moreConsents"
      >
        {{ consentLoading ? '正在读取…' : '加载更多授权' }}
      </button>
    </section>
  </main>
</template>
