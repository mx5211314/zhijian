<script setup lang="ts">
import AppSelect from './AppSelect.vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { Download, FileText, Images, Printer, QrCode } from '@lucide/vue'
import type { BookDetail } from '../lib/memory-books'
import { errorMessage } from '../lib/api'
import {
  downloadBookBlob,
  memoryBookOutput,
  memoryBookShareUrl,
  type OutputFormat,
  type OutputPreview,
} from '../lib/memory-book-output'

const props = defineProps<{ detail: BookDetail; dirty: boolean; busy: boolean }>()
const format = ref<OutputFormat>('BOOK'),
  photosPerPage = ref<1 | 4>(4),
  includeQr = ref(false)
const working = ref(false),
  confirmed = ref(false),
  error = ref(''),
  feedback = ref('')
const preview = ref<OutputPreview>(),
  qrUrl = ref(''),
  qrBlob = ref<Blob>()
const shared = computed(() => props.detail.book.status === 'SHARED' && !!props.detail.book.circleId)
const ready = computed(
  () =>
    !props.dirty &&
    props.detail.book.status !== 'DRAFT' &&
    props.detail.entries.length > 0 &&
    props.detail.entries.every((e) => e.available),
)
const shareUrl = computed(() => memoryBookShareUrl(props.detail.book.id))
const disabled = computed(() => working.value || props.busy)
let serial = 0,
  alive = true
function clearQr() {
  if (qrUrl.value) URL.revokeObjectURL(qrUrl.value)
  qrUrl.value = ''
  qrBlob.value = undefined
}
function reset() {
  serial++
  preview.value = undefined
  confirmed.value = false
  error.value = ''
  feedback.value = ''
}
watch(
  () => [props.detail.book.id, props.detail.book.revision, props.dirty],
  () => {
    reset()
    clearQr()
    if (!shared.value) includeQr.value = false
  },
)
watch([format, photosPerPage, includeQr], reset)
onBeforeUnmount(() => {
  alive = false
  serial++
  clearQr()
})
function input() {
  return {
    revision: props.detail.book.revision,
    format: format.value,
    photosPerPage: photosPerPage.value,
    shareUrl:
      includeQr.value && shared.value && format.value !== 'PHOTOS' ? shareUrl.value : undefined,
    confirmed: confirmed.value,
  }
}
async function run(action: (request: number) => Promise<void>) {
  if (disabled.value) return
  const request = ++serial
  working.value = true
  error.value = ''
  feedback.value = ''
  try {
    await action(request)
  } catch (cause) {
    if (alive && request === serial) error.value = errorMessage(cause)
  } finally {
    if (alive) working.value = false
  }
}
async function inspect() {
  confirmed.value = false
  await run(async (request) => {
    const result = await memoryBookOutput.preview(props.detail.book.id, input())
    if (alive && request === serial) preview.value = result
  })
}
async function download() {
  if (!preview.value || !confirmed.value || !ready.value) return
  await run(async (request) => {
    const kind = format.value,
      id = props.detail.book.id
    const blob = await memoryBookOutput.download(id, input())
    if (!alive || request !== serial) return
    downloadBookBlob(
      blob,
      `between-memory-book-${id}${kind === 'PHOTOS' ? '-print-photos.pdf' : kind === 'IMAGES' ? '-photos.zip' : '.pdf'}`,
    )
    feedback.value = '文件已生成，已开始下载。'
  })
}
async function makeQr() {
  await run(async (request) => {
    const blob = await memoryBookOutput.qr(
      props.detail.book.id,
      props.detail.book.revision,
      shareUrl.value,
    )
    if (!alive || request !== serial) return
    clearQr()
    qrBlob.value = blob
    qrUrl.value = URL.createObjectURL(blob)
  })
}
</script>

<template>
  <section
    class="paper-panel memory-editor memory-output"
    aria-label="记忆册与实体输出"
    :aria-busy="working"
  >
    <p class="memory-eyebrow">让回忆，有可以握在手里的样子</p>
    <h2>保存与打印</h2>
    <p class="memory-hint">
      PDF 保留文字与照片，照片页适合 A4 打印，高清图片包保留服务端最大尺寸。
    </p>
    <p v-if="!ready" class="memory-output-notice">
      请先核对并确认保存当前回忆册，再生成文件。调整后需要重新确认。
    </p>
    <div class="memory-output-formats" role="group" aria-label="输出格式">
      <button
        v-for="option in [
          { value: 'BOOK', title: 'PDF 回忆册', hint: '封面、正文与照片', icon: FileText },
          { value: 'PHOTOS', title: '打印照片页', hint: 'A4 纸张，完整照片', icon: Printer },
          { value: 'IMAGES', title: '高清图片包', hint: '原尺寸照片 ZIP', icon: Images },
        ] as const"
        :key="option.value"
        class="memory-output-format"
        :aria-pressed="format === option.value"
        :disabled="disabled"
        @click="format = option.value"
      >
        <component :is="option.icon" :size="22" /><strong>{{ option.title }}</strong
        ><small>{{ option.hint }}</small>
      </button>
    </div>
    <label v-if="format === 'PHOTOS'" class="memory-field"
      >每页照片数
      <AppSelect v-model="photosPerPage" :disabled="disabled">
        <option :value="1">1 张 · 大幅照片</option>
        <option :value="4">4 张 · 四宫格</option>
      </AppSelect>
    </label>
    <label v-if="shared && format !== 'PHOTOS'" class="memory-check"
      ><input
        v-model="includeQr"
        type="checkbox"
        :disabled="disabled"
      />在回忆册或图片包内附上分享二维码</label
    >
    <button class="button" :disabled="disabled || !ready" @click="inspect">
      {{ working ? '正在生成…' : '核对输出内容' }}
    </button>
    <div v-if="preview" class="memory-output-summary" role="status">
      <strong>{{ preview.title }}</strong>
      <p>
        {{ preview.recordCount }} 段记录 · {{ preview.photoCount }} 张照片<span
          v-if="preview.pageCount"
        >
          · {{ preview.pageCount }} 页 A4</span
        >
      </p>
      <p v-if="format !== 'IMAGES' && preview.lowResolutionCount" class="memory-output-warning">
        {{ preview.lowResolutionCount }} 张照片在当前版面下低于 150 DPI，较大幅面打印可能不够清晰。
      </p>
      <p v-if="format === 'PHOTOS'" class="memory-hint">
        打印时选择 A4、100% 实际尺寸；照片保持完整比例，不裁剪。
      </p>
      <p v-if="format === 'IMAGES'" class="memory-hint">
        不放大照片，不恢复上传前文件；编号顺序与册内一致。
      </p>
      <label class="memory-check"
        ><input
          v-model="confirmed"
          type="checkbox"
          :disabled="disabled"
        />我已核对本册内容与参与人的输出授权，确认下载</label
      >
      <button
        class="button button-primary"
        :disabled="disabled || !ready || !confirmed"
        @click="download"
      >
        <Download :size="16" />下载{{
          format === 'BOOK' ? 'PDF 回忆册' : format === 'PHOTOS' ? '打印照片页' : '高清图片包'
        }}
      </button>
    </div>
    <p v-if="error" class="memory-error" role="alert">{{ error }}</p>
    <p v-if="feedback" role="status">{{ feedback }}</p>
    <div v-if="shared" class="memory-output-sharing">
      <div>
        <h3>扫码，再回到这些片刻</h3>
        <p class="memory-hint">
          扫码后需要登录并拥有当前圈子权限。取消分享或来源失效后，将无法继续访问。
        </p>
        <a :href="shareUrl" class="memory-output-link">打开这本回忆册的分享页</a>
        <button class="button" :disabled="disabled || !ready" @click="makeQr">
          <QrCode :size="16" />生成分享二维码
        </button>
      </div>
      <div v-if="qrUrl" class="memory-output-qr">
        <img :src="qrUrl" alt="这本回忆册的分享二维码" width="180" height="180" />
        <button
          class="button"
          :disabled="disabled"
          @click="qrBlob && downloadBookBlob(qrBlob, 'between-memory-book-qr.png')"
        >
          下载二维码 PNG
        </button>
      </div>
    </div>
  </section>
</template>
