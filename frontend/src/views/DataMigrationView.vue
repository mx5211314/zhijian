<script setup lang="ts">
import AppSelect from '../components/AppSelect.vue'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ArrowLeft, Download, FolderInput, Image, RefreshCw } from '@lucide/vue'
import { isAxiosError } from 'axios'
import { api, errorMessage } from '../lib/api'
import { dataMigration, importGroups, manifest, markPreviewDuplicates, MAX_IMPORT_ITEMS, readImportFiles, releasePreviews, textPreview,
  type ExportScope, type MigrationCounts, type MigrationJob, type PreviewItem } from '../lib/data-migration'
import { randomUuid } from '../lib/crypto'
import type { Circle } from '../types'
import PageHeader from '../components/PageHeader.vue'
import PageSteps from '../components/PageSteps.vue'

const circles = ref<Circle[]>([]), items = ref<PreviewItem[]>([]), jobs = ref<MigrationJob[]>([])
const job = ref<MigrationJob>(), cursor = ref<string>(), circle = ref(''), pane = ref<'import' | 'export'>('import')
const loading = ref(true), reading = ref(false), running = ref(false), creating = ref(false), pausing = ref(false)
const error = ref(''), feedback = ref(''), stage = ref(''), fileErrors = ref<string[]>([])
const confirmed = ref(false), pasted = ref(''), pastedDate = ref(''), requestKey = ref(randomUuid())
const jobErrors = ref<Record<string, string>>({})
const localFiles = new Map<string, File>()
const groups = computed(() => importGroups(items.value))
const selected = computed(() => items.value.filter((i) => i.selected))
const duplicates = computed(() => selected.value.filter((i) => i.duplicate).length)
const estimated = computed(() => groups.value.reduce((sum, group) => sum + group.records, 0))
const activeCircles = computed(() => circles.value.filter((c) => c.status === 'ACTIVE'))
const targetName = computed(() => circles.value.find((c) => String(c.id) === circle.value)?.name ?? '仅自己')
const exportCircle = ref(''), exportFrom = ref(''), exportTo = ref(''), format = ref<ExportScope['format']>('ZIP')
const exportPreview = ref<{ counts: MigrationCounts; scope: string }>(), exportConfirmed = ref(false), exporting = ref(false)
const progress = computed(() => !job.value ? 0 : Math.round(100 * (job.value.report.imported + job.value.report.duplicates) / Math.max(1, job.value.report.total)))
let alive = true
watch([exportCircle, exportFrom, exportTo, format], () => { exportPreview.value = undefined; exportConfirmed.value = false })
function changed() {
  confirmed.value = false; requestKey.value = randomUuid(); items.value = markPreviewDuplicates(items.value)
}
async function loadJobs(more = false) {
  const page = await dataMigration.jobs(more ? cursor.value : undefined)
  if (alive) { jobs.value = more ? [...jobs.value, ...page.items] : page.items; cursor.value = page.nextCursor }
}
async function load() {
  loading.value = true; error.value = ''
  try { const [scope] = await Promise.all([api.circles(), loadJobs()]); if (alive) circles.value = scope }
  catch (cause) { if (alive) error.value = errorMessage(cause) }
  finally { if (alive) loading.value = false }
}
onMounted(load)
onBeforeUnmount(() => { alive = false; pausing.value = true; releasePreviews(items.value); localFiles.clear() })
async function choose(event: Event) {
  const input = event.target as HTMLInputElement, files = Array.from(input.files ?? []); input.value = ''
  if (!files.length || reading.value) return
  reading.value = true; error.value = ''; fileErrors.value = []; feedback.value = ''
  try {
    const result = await readImportFiles(files, (name) => { stage.value = '正在预览 ' + name })
    if (!alive) { releasePreviews(result.items); return }
    fileErrors.value = result.errors
    if (job.value) {
      let matched = 0
      for (const item of result.items) if (item.file && item.fingerprint && job.value.items.some((i) => i.fingerprint === item.fingerprint && i.status === 'PENDING')) {
        localFiles.set(item.fingerprint, item.file); matched++
      }
      releasePreviews(result.items)
      feedback.value = '已匹配 ' + matched + ' 张待导入照片，可以继续导入。'
    } else {
      if (items.value.length + result.items.length > MAX_IMPORT_ITEMS) { releasePreviews(result.items); throw new Error('每批最多 200 个条目，请完成本批后继续。') }
      items.value.push(...result.items); changed()
    }
  } catch (cause) { error.value = errorMessage(cause) }
  finally { reading.value = false; stage.value = '' }
}
function addText() {
  try {
    const paragraphs = pasted.value.split(/^\s*---\s*$/m).map((s) => s.trim()).filter(Boolean)
    if (items.value.length + paragraphs.length > MAX_IMPORT_ITEMS) throw new Error('每批最多 200 个条目。')
    const next = paragraphs.map((body, index) => textPreview(body, '粘贴的文字 ' + (index + 1), { title: '', occurredOn: pastedDate.value || undefined }))
    items.value.push(...next); pasted.value = ''; changed(); error.value = ''
  } catch (cause) { error.value = errorMessage(cause) }
}
function statusLabel(status: string) { return ({ PENDING: '待处理', READY: '已上传，待发布', IMPORTED: '已导入', DUPLICATE: '重复，已跳过' } as Record<string, string>)[status] ?? status }
async function start() {
  if (creating.value || !confirmed.value || !selected.value.length) return
  creating.value = true; error.value = ''; feedback.value = ''
  try {
    for (const item of selected.value) if (item.file && item.fingerprint) localFiles.set(item.fingerprint, item.file)
    const result = await dataMigration.create(requestKey.value, circle.value ? Number(circle.value) : undefined, manifest(items.value))
    if (!alive) return
    job.value = result
    await run()
  } catch (cause) { if (alive) error.value = errorMessage(cause) }
  finally { if (alive) creating.value = false }
}
async function recover() {
  if (!job.value) return
  try { const latest = await dataMigration.get(job.value.id); if (alive) job.value = latest } catch { /* 保留上次已确认的回执，下一次继续前再取服务端进度。 */ }
}
async function run() {
  if (!job.value || running.value) return
  running.value = true; pausing.value = false; error.value = ''; feedback.value = ''; jobErrors.value = {}
  try {
    job.value = await dataMigration.get(job.value.id)
    const keys = [...new Set(job.value.items.map((i) => i.groupKey))]
    for (const key of keys) {
      if (!alive || pausing.value) break
      const group = job.value.items.filter((i) => i.groupKey === key)
      if (group.every((i) => ['IMPORTED', 'DUPLICATE'].includes(i.status))) continue
      let ready = true
      for (const item of group) if (item.kind === 'PHOTO' && item.status === 'PENDING') {
        if (!alive || pausing.value) { ready = false; break }
        const file = localFiles.get(item.fingerprint ?? '')
        if (!file) { jobErrors.value[item.id] = '请重新选择原文件或原归档以继续。'; ready = false; continue }
        stage.value = '正在上传 ' + item.filename
        try { job.value = await dataMigration.upload(job.value.id, item.id, file) }
        catch (cause) { jobErrors.value[item.id] = errorMessage(cause); ready = false; await recover() }
      }
      if (ready && alive && !pausing.value) {
        stage.value = '正在保存这一组记录'
        try { job.value = await dataMigration.commit(job.value.id, key) }
        catch (cause) { jobErrors.value[key] = errorMessage(cause); await recover() }
      }
    }
    await recover()
    if (alive) {
      feedback.value = job.value.report.remaining ? (pausing.value ? '已暂停。' : '部分条目尚未完成。') + '成功进度已保存，可继续导入。' : '本批导入完成，数量核对结果已更新。'
      await loadJobs()
    }
  } catch (cause) { if (alive) error.value = errorMessage(cause) }
  finally { if (alive) { running.value = false; stage.value = '' } }
}
async function openJob(row: MigrationJob) {
  error.value = ''; feedback.value = ''; jobErrors.value = {}
  try { const result = await dataMigration.get(row.id); if (alive) { releasePreviews(items.value); items.value = []; localFiles.clear(); job.value = result } }
  catch (cause) { error.value = errorMessage(cause) }
}
function newBatch() {
  releasePreviews(items.value); items.value = []; job.value = undefined; localFiles.clear(); confirmed.value = false
  error.value = ''; feedback.value = ''; jobErrors.value = {}; fileErrors.value = []; requestKey.value = randomUuid()
}
function scope(confirmed = false): ExportScope {
  if (exportFrom.value && exportTo.value && exportFrom.value > exportTo.value) throw new Error('开始日期不能晚于结束日期。')
  return { circleId: exportCircle.value ? Number(exportCircle.value) : undefined, from: exportFrom.value || undefined, to: exportTo.value || undefined, format: format.value, confirmed }
}
async function previewExport() {
  exporting.value = true; error.value = ''; feedback.value = ''
  try { exportPreview.value = await dataMigration.preview(scope()) }
  catch (cause) { error.value = errorMessage(cause) }
  finally { exporting.value = false }
}
async function download() {
  if (!exportConfirmed.value || exporting.value) return
  exporting.value = true; error.value = ''; feedback.value = ''
  try {
    const blob = await dataMigration.export(scope(true)), url = URL.createObjectURL(blob), link = document.createElement('a')
    link.href = url; link.download = 'between-migration-' + new Date().toISOString().slice(0, 10) + '.' + format.value.toLowerCase()
    document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000)
    feedback.value = format.value + ' 导出已交给浏览器下载。文件内包含实际导出数量。'; exportConfirmed.value = false
  } catch (cause) {
    if (isAxiosError(cause) && cause.response?.data instanceof Blob) {
      try { error.value = (JSON.parse(await cause.response.data.text()) as { message: string }).message } catch { error.value = errorMessage(cause) }
    } else error.value = errorMessage(cause)
  } finally { exporting.value = false }
}
async function moreJobs() { try { await loadJobs(true) } catch (cause) { error.value = errorMessage(cause) } }
</script>

<template>
  <main class="migration-page">
    <RouterLink class="migration-back" to="/profile"><ArrowLeft :size="16" />我的空间</RouterLink>
    <PageHeader eyebrow="让散落的片刻，有处安放" title="批量导入与迁移" description="把旧照片和文字带进来，也随时带走自己的记录。" />
    <div class="migration-tabs" aria-label="导入与导出">
      <button :aria-pressed="pane === 'import'" :disabled="running || reading" @click="pane = 'import'"><FolderInput :size="18" />导入内容</button>
      <button :aria-pressed="pane === 'export'" :disabled="running || reading" @click="pane = 'export'"><Download :size="18" />导出数据</button>
    </div>
    <PageSteps
      v-if="pane === 'import'"
      label="导入进度"
      :steps="['选择内容', '检查预览', '导入完成']"
      :current="job ? (job.report.remaining ? 2 : 3) : items.length ? 2 : 1"
    />
    <PageSteps
      v-else
      label="导出进度"
      :steps="['设置范围', '核对并下载']"
      :current="exportPreview ? 2 : 1"
    />
    <p v-if="error" class="migration-error" role="alert">{{ error }}<button v-if="loading" @click="load">重试</button></p>
    <p v-if="feedback" class="migration-feedback" role="status">{{ feedback }}</p>
    <p v-if="loading" role="status">正在加载圈子与导入任务…</p>
    <template v-else-if="pane === 'import'">
      <section v-if="!job" class="migration-card" aria-labelledby="migration-select">
        <h2 id="migration-select"><span>01</span>选择要搬进来的内容</h2>
        <label class="migration-field">目标圈子<AppSelect v-model="circle" :disabled="reading || creating" @change="changed"><option value="">仅自己</option><option v-for="c in activeCircles" :key="c.id" :value="String(c.id)">{{ c.name }}</option></AppSelect></label>
        <p class="migration-hint">{{ circle ? '导入后目标圈子内的成员可以看到这些记录。' : '导入后只有自己可以看到，可稍后分享。' }}</p>
        <label class="migration-drop"><Image :size="28" /><strong>选择照片、文字或归档</strong><span>可一次选多个文件，每批最多 200 个条目</span><input type="file" multiple accept="image/*,.txt,.md,.json,.zip" :disabled="reading || creating" aria-label="选择导入文件" @change="choose" /></label>
        <p class="migration-hint">照片支持 JPG、PNG 及浏览器可转换的图片；文字支持 UTF-8 TXT、Markdown、JSON。ZIP 可恢复“之间”导出的照片与文字。HEIC 请先转换。</p>
        <details class="migration-paste"><summary>直接粘贴多段文字</summary><label class="migration-field">文字内容<textarea v-model="pasted" rows="5" placeholder="多条记录之间单独写一行 ---" /></label><label class="migration-field">文字发生日期<input v-model="pastedDate" type="date" /></label><button class="button" :disabled="!pasted.trim() || reading" @click="addText">加入预览</button></details>
        <p v-if="reading" role="status">{{ stage }}</p>
        <ul v-if="fileErrors.length" class="migration-errors" aria-label="文件读取结果"><li v-for="message in fileErrors" :key="message">{{ message }}</li></ul>
      </section>
      <section v-if="!job && items.length" class="migration-card" aria-labelledby="migration-preview">
        <h2 id="migration-preview"><span>02</span>导入前预览</h2>
        <p class="migration-hint">按拍摄日期分组，同日照片每 6 张组成一条记录；没有拍摄日期的照片单独保留，可手动填写。</p>
        <div class="migration-totals"><strong>{{ selected.length }}<small>已选条目</small></strong><strong>{{ duplicates }}<small>本批重复</small></strong><strong>{{ estimated }}<small>预计新增记录</small></strong></div>
        <p class="migration-hint">开始后还会检测本人此前导入到同一目标的重复文件，最终以任务核对结果为准。</p>
        <section v-for="group in groups" :key="group.key" class="migration-date-group" :aria-label="group.label + '导入预览'">
          <h3>{{ group.label }}<small>{{ group.items.length }} 个条目</small></h3>
          <div class="migration-preview-grid">
            <article v-for="item in group.items" :key="item.id" class="migration-preview-item" :class="{ 'is-duplicate': item.duplicate }">
              <label class="migration-selection"><input v-model="item.selected" type="checkbox" :aria-label="'导入 ' + item.filename" @change="changed" /><span>{{ item.filename }}</span></label>
              <img v-if="item.previewUrl" :src="item.previewUrl" :alt="item.filename + '预览'" loading="lazy" />
              <label v-if="item.kind === 'TEXT'" class="migration-field">标题<input v-model="item.title" maxlength="100" @input="changed" /></label>
              <label class="migration-field">{{ item.kind === 'PHOTO' ? '照片说明' : '正文' }}<textarea v-model="item.body" :rows="item.kind === 'PHOTO' ? 2 : 4" :maxlength="item.kind === 'PHOTO' ? 300 : 10000" @input="changed" /></label>
              <label class="migration-field">发生日期<input v-model="item.occurredOn" type="date" @change="changed" /></label>
              <p v-if="item.duplicate" class="migration-duplicate">相同内容将在本批跳过</p>
            </article>
          </div>
        </section>
        <div class="migration-confirm"><label><input v-model="confirmed" type="checkbox" :disabled="reading || creating" />我已核对预览，将 {{ selected.length }} 个条目导入「{{ targetName }}」</label><button class="button button-primary" :disabled="!confirmed || !selected.length || reading || creating" @click="start">{{ creating ? '正在创建导入任务…' : '确认并开始导入' }}</button></div>
      </section>
      <section v-if="job" class="migration-card" aria-labelledby="migration-progress">
        <h2 id="migration-progress"><span>02</span>{{ job.report.remaining ? '导入进度' : '导入完成' }}</h2>
        <p>目标：<strong>{{ job.circleName }}</strong></p>
        <progress :value="progress" max="100" :aria-label="'导入进度 ' + progress + '%'" />
        <p role="status">{{ running ? stage : job.report.remaining ? '进度已保存，准备好后可以继续。' : '所有条目均已处理。' }}</p>
        <div class="migration-totals"><strong>{{ job.report.imported }}<small>成功条目</small></strong><strong>{{ job.report.duplicates }}<small>重复跳过</small></strong><strong>{{ job.report.remaining }}<small>待继续</small></strong></div>
        <div class="migration-actions"><button v-if="running" class="button" :disabled="pausing" @click="pausing = true">{{ pausing ? '正在暂停…' : '暂停导入' }}</button><template v-else><button v-if="job.report.remaining" class="button button-primary" :disabled="reading" @click="run"><RefreshCw :size="16" />继续导入</button><button class="button" @click="newBatch">新建一批导入</button></template></div>
        <label v-if="job.report.remaining && !running" class="migration-resume-file">重新选择原文件或原 ZIP / JSON（只匹配未完成照片）<input type="file" multiple accept="image/*,.zip,.json" :disabled="reading" aria-label="重新选择续导文件" @change="choose" /></label>
        <p v-if="reading" role="status">{{ stage }}</p>
        <ul v-if="fileErrors.length" class="migration-errors"><li v-for="message in fileErrors" :key="message">{{ message }}</li></ul>
        <details class="migration-item-status" open><summary>查看每个条目的结果</summary><ul><li v-for="item in job.items" :key="item.id"><span>{{ item.filename }}</span><strong>{{ statusLabel(item.status) }}</strong><p v-if="jobErrors[item.id] || jobErrors[item.groupKey]" class="migration-error">{{ jobErrors[item.id] || jobErrors[item.groupKey] }}</p></li></ul></details>
        <h3>导入前后数量核对</h3>
        <div class="migration-table-wrap"><table><thead><tr><th>核对范围</th><th>记录</th><th>照片</th></tr></thead><tbody><tr><th>导入前</th><td>{{ job.report.before.records }}</td><td>{{ job.report.before.photos }}</td></tr><tr><th>本批新增</th><td>{{ job.report.newRecords }}</td><td>{{ job.report.newPhotos }}</td></tr><tr><th>预计导入后</th><td>{{ job.report.expected.records }}</td><td>{{ job.report.expected.photos }}</td></tr><tr><th>当前实际</th><td>{{ job.report.current.records }}</td><td>{{ job.report.current.photos }}</td></tr></tbody></table></div>
        <p class="migration-hint">{{ job.report.total }} 个源条目 = {{ job.report.imported }} 个成功 + {{ job.report.duplicates }} 个重复 + {{ job.report.remaining }} 个待处理。</p>
        <p :class="job.report.reconciled ? 'migration-feedback' : 'migration-hint'">{{ job.report.reconciled ? '数量核对一致。' : '当前数量与预计值有差异；同一目标内其他新增、编辑或删除也会影响实际数量。' }}{{ !job.report.sourcesIntact ? ' 本批已导入的部分记录或照片后来发生了变化。' : '' }}</p>
      </section>
      <section class="migration-card" aria-labelledby="migration-history"><h2 id="migration-history"><span>03</span>导入任务历史</h2><p v-if="!jobs.length" class="migration-hint">尚无导入任务，完成预览后即可开始。</p><ul v-else class="migration-history"><li v-for="row in jobs" :key="row.id"><div><strong>{{ row.circleName }}</strong><small>{{ row.report.total }} 个条目 · 成功 {{ row.report.imported }} · 待继续 {{ row.report.remaining }}</small></div><button class="button" :disabled="running || reading || creating" @click="openJob(row)">{{ row.report.remaining ? '打开续导' : '查看结果' }}</button></li></ul><button v-if="cursor" class="button" :disabled="running" @click="moreJobs">加载更多任务</button></section>
    </template>
    <section v-else-if="!loading" class="migration-card" aria-labelledby="migration-export">
      <h2 id="migration-export"><span>01</span>带走自己的记录</h2><p class="migration-hint">导出本人当前可读的主记录和照片，最多 500 条记录、64 MiB 照片。需要包含本人补充或逐条授权内容时，可使用<RouterLink to="/data-export">个人数据导出</RouterLink>。</p>
      <div class="migration-export-fields"><label class="migration-field">导出范围<AppSelect v-model="exportCircle" :disabled="exporting"><option value="">本人全部可读主记录</option><option v-for="c in circles" :key="c.id" :value="String(c.id)">{{ c.name }}</option></AppSelect></label><label class="migration-field">文件格式<AppSelect v-model="format" :disabled="exporting"><option value="ZIP">ZIP · 文字与照片归档</option><option value="JSON">JSON · 可迁移的完整数据</option><option value="PDF">PDF · 便于阅读和打印</option></AppSelect></label><label class="migration-field">开始日期（可不填）<input v-model="exportFrom" type="date" :disabled="exporting" /></label><label class="migration-field">结束日期（可不填）<input v-model="exportTo" type="date" :disabled="exporting" /></label></div>
      <p class="migration-hint">日期按事情发生时间筛选；不填日期时包含未注明日期的记录。JSON / ZIP 可以重新导入，PDF 用作阅读副本。</p>
      <button class="button" :disabled="exporting" @click="previewExport">{{ exporting ? '正在处理…' : '核对导出数量' }}</button>
      <div v-if="exportPreview" class="migration-export-check"><h3>「{{ exportPreview.scope }}」</h3><p>当前有 <strong>{{ exportPreview.counts.records }}</strong> 条记录、<strong>{{ exportPreview.counts.photos }}</strong> 张照片可导出。</p><label><input v-model="exportConfirmed" type="checkbox" :disabled="exporting" />我已核对范围，确认下载自己的数据</label><button class="button button-primary" :disabled="!exportConfirmed || exporting || !exportPreview.counts.records" @click="download">下载 {{ format }}</button><p class="migration-hint">下载时会重新核对权限与实际数量，文件内保留最终数量。</p></div>
    </section>
  </main>
</template>

<style scoped>
.migration-page{width:100%;max-width:920px;margin:0 auto;padding:24px 16px 60px;color:var(--theme-ink);min-width:0}.migration-back{display:inline-flex;align-items:center;gap:8px;min-height:44px;font-size:13px;color:var(--theme-ink)}.migration-heading{padding:22px 0}.migration-kicker{font-size:12px;letter-spacing:.1em;color:var(--theme-ink)}.migration-heading h1{font-size:clamp(25px,5vw,34px);font-weight:650;margin:9px 0}.migration-heading p{font-size:14px;color:var(--theme-ink);line-height:1.8}.migration-tabs{display:flex;gap:6px;padding:5px;background:var(--theme-surface-soft);border-radius:14px;margin-bottom:20px}.migration-tabs button{display:flex;gap:9px;align-items:center;justify-content:center;flex:1;min-height:46px;border-radius:10px;font-size:14px}.migration-tabs button[aria-pressed=true]{background:var(--theme-surface);box-shadow:0 1px 5px rgb(174 55 43 / 6%)}.migration-card{background:var(--theme-surface);border:1px solid var(--theme-line);border-radius:18px;padding:24px;margin:16px 0;min-width:0}.migration-card h2{display:flex;align-items:center;gap:12px;font-size:18px;font-weight:600;margin:0 0 20px}.migration-card h2>span{font-size:12px;color:var(--theme-ink);border:1px solid var(--theme-line);padding:4px 6px;border-radius:6px}.migration-card h3{font-size:15px;margin:20px 0 12px;font-weight:600}.migration-field{display:flex;flex-direction:column;gap:7px;font-size:12px;color:var(--theme-ink);min-width:0}.migration-field input,.migration-field select,.migration-field textarea{border:1px solid var(--theme-line);border-radius:9px;background:var(--theme-surface);padding:11px 12px;color:var(--theme-ink);font:inherit;font-size:14px;min-height:44px;width:100%;min-width:0;max-width:100%}.migration-field textarea{resize:vertical}.migration-hint{font-size:12px;line-height:1.85;color:var(--theme-muted);margin:10px 0;overflow-wrap:anywhere}.migration-hint a{text-decoration:underline}.migration-drop{position:relative;display:flex;flex-direction:column;gap:10px;align-items:center;justify-content:center;padding:28px 16px;border:1.5px dashed var(--theme-line);border-radius:13px;background:var(--theme-surface-soft);margin:18px 0 12px;cursor:pointer;text-align:center}.migration-drop strong{font-size:15px}.migration-drop span{font-size:12px;color:var(--theme-ink)}.migration-drop input{position:absolute;inset:0;opacity:0;cursor:pointer;width:100%}.migration-drop:focus-within{outline:2px solid var(--theme-focus);outline-offset:3px}.migration-paste{margin-top:20px}.migration-paste summary,.migration-item-status summary{cursor:pointer;min-height:44px;align-content:center;font-size:13px}.migration-paste .migration-field{margin:12px 0}.migration-totals{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;background:var(--theme-surface-soft);border-radius:12px;padding:18px 8px;margin:16px 0}.migration-totals>strong{text-align:center;font-size:26px;font-weight:550}.migration-totals small{display:block;font-size:12px;font-weight:400;color:var(--theme-muted);margin-top:5px}.migration-date-group{margin:24px 0}.migration-date-group h3{display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px}.migration-date-group h3 small{font-size:12px;font-weight:400;color:var(--theme-muted)}.migration-preview-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}.migration-preview-item{border:1px solid var(--theme-line);border-radius:12px;padding:12px;min-width:0}.migration-preview-item>img{width:100%;height:150px;object-fit:cover;border-radius:7px;margin:10px 0}.migration-preview-item .migration-field{margin-top:10px}.migration-selection{display:flex;gap:9px;align-items:center;min-height:44px;font-size:12px;overflow-wrap:anywhere}.migration-selection span{min-width:0}.migration-selection input,.migration-confirm input,.migration-export-check input{width:18px;height:18px;flex-shrink:0;accent-color:var(--theme-focus)}.is-duplicate{background:var(--theme-surface-soft)}.migration-duplicate{font-size:12px;color:var(--theme-warning);margin-top:10px}.migration-confirm{display:flex;flex-wrap:wrap;gap:18px;align-items:center;justify-content:space-between;border-top:1px solid var(--theme-line);padding-top:20px;margin-top:20px}.migration-confirm label,.migration-export-check label{display:flex;gap:10px;align-items:center;font-size:13px;line-height:1.8;min-height:44px}.migration-card .button{min-height:44px;white-space:normal;text-align:center;display:inline-flex;align-items:center;justify-content:center;gap:8px;max-width:100%}.migration-feedback{background:var(--theme-surface-soft);padding:12px 15px;border-radius:10px;font-size:13px;line-height:1.8;margin:12px 0}.migration-error,.migration-errors{background:var(--theme-danger-soft);color:var(--theme-danger);padding:12px 15px;border-radius:9px;font-size:12px;line-height:1.85;overflow-wrap:anywhere;margin:12px 0}.migration-errors{list-style:disc;padding-left:28px}.migration-actions{display:flex;gap:12px;flex-wrap:wrap;margin:16px 0}.migration-resume-file{display:flex;flex-direction:column;gap:12px;padding:16px;background:var(--theme-surface-soft);border-radius:10px;font-size:12px;line-height:1.8;min-width:0}.migration-resume-file input{max-width:100%;width:100%;min-height:44px}.migration-item-status ul{margin:8px 0}.migration-item-status li{display:flex;gap:10px;justify-content:space-between;flex-wrap:wrap;font-size:12px;line-height:1.8;border-bottom:1px solid var(--theme-line);padding:10px 0;overflow-wrap:anywhere}.migration-item-status li span{flex:1;min-width:0}.migration-item-status li strong{font-weight:500}.migration-item-status li p{width:100%;margin:0}.migration-card progress{display:block;width:100%;accent-color:var(--theme-focus);height:14px;margin:16px 0}.migration-table-wrap{max-width:100%;overflow-x:auto}.migration-card table{width:100%;font-size:13px;border-collapse:collapse}.migration-card th,.migration-card td{padding:11px 7px;text-align:left;border-bottom:1px solid var(--theme-line);font-weight:400}.migration-card thead th{background:var(--theme-surface-soft);font-weight:550}.migration-history li{display:flex;gap:12px;align-items:center;justify-content:space-between;border-bottom:1px solid var(--theme-line);padding:14px 0}.migration-history li>div{min-width:0;overflow-wrap:anywhere}.migration-history strong{font-size:14px;font-weight:500}.migration-history small{display:block;font-size:12px;color:var(--theme-muted);margin-top:6px}.migration-history .button{flex-shrink:0;font-size:12px}.migration-export-fields{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin:20px 0}.migration-export-check{border-top:1px solid var(--theme-line);margin-top:24px;padding-top:10px}.migration-export-check>button{margin-top:18px}.migration-export-check>p{font-size:13px;line-height:1.65}@media(max-width:640px){.migration-page{padding:16px 12px 48px}.migration-card{padding:18px 14px;border-radius:14px}.migration-preview-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.migration-preview-item{padding:9px}.migration-export-fields{grid-template-columns:1fr}.migration-confirm>button{width:100%}.migration-heading{padding:15px 0}.migration-field input[type=date]{font-size:13px;padding:10px 6px}}@media(max-width:360px){.migration-preview-grid{grid-template-columns:1fr}.migration-history li{flex-wrap:wrap}.migration-card{padding:16px 12px}}
</style>
