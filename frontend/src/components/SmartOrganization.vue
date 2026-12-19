<script setup lang="ts">
import AppSelect from './AppSelect.vue'
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import { ScanText, Sparkles } from '@lucide/vue'
import type { Media } from '../types'
import type { PendingPhoto } from '../lib/local-drafts'
import { coordinateLabel } from '../lib/photo-metadata'
import { similarPhotoHashes } from '../lib/photo-fingerprint'
import {
  appendConfirmedText,
  suggestRecordSummary,
  type SummarySource,
} from '../lib/record-summary'
import { recognizePhotoText } from '../lib/local-ocr'
import { IMAGE_ACCEPT } from '../lib/image-upload'

const props = defineProps<{
  source: SummarySource
  photos: Media[]
  pendingPhotos: PendingPhoto[]
  disabled?: boolean
}>()
const emit = defineEmits<{
  body: [value: string]
  date: [value: string]
  location: [value: string]
}>()
const open = ref(false),
  summary = ref(''),
  summaryReady = ref(false),
  error = ref(''),
  notice = ref('')
const trigger = ref<HTMLButtonElement>()
const contentId = useId()
const summaryEdited = ref(false),
  summarySourceChanged = ref(false),
  summaryDismissed = ref(false)
let dismissedSummarySource: string | undefined
function summarySignature(body = props.source.body) {
  return JSON.stringify([
    props.source.title,
    body,
    props.source.occurredOn,
    props.source.timeLabel,
    props.source.location,
  ])
}
async function close() {
  open.value = false
  await nextTick()
  trigger.value?.focus({ preventScroll: true })
  const area = trigger.value?.closest('.composer-scroll')
  const box = trigger.value?.getBoundingClientRect(),
    bounds = area?.getBoundingClientRect()
  if (area && box && bounds && box.top < bounds.top + 12)
    area.scrollTop += box.top - bounds.top - 12
  else if (area && box && bounds && box.bottom > bounds.bottom - 12)
    area.scrollTop += box.bottom - bounds.bottom + 12
}
function keyboard(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !open.value || event.defaultPrevented) return
  event.preventDefault()
  event.stopPropagation()
  if (ocrBusy.value) cancelOcr()
  else void close()
}
const places = ref<Record<string, string>>({}),
  dismissed = ref<string[]>([])
const ocrText = ref(''),
  ocrDone = ref(false),
  ocrBusy = ref(false),
  ocrProgress = ref('')
const selectedPhoto = ref(''),
  language = ref<'chi_sim+eng' | 'eng'>('chi_sim+eng')
const sourceName = ref(''),
  confidence = ref(0)
let summaryTimer: ReturnType<typeof setTimeout> | undefined
let controller: AbortController | undefined
let generation = 0
const hints = computed(() =>
  props.pendingPhotos.filter((photo) => photo.captureDate || photo.coordinates),
)
const duplicates = computed(() =>
  props.pendingPhotos.flatMap((photo, index) => {
    const earlier = props.pendingPhotos
      .slice(0, index)
      .find(
        (other) =>
          (photo.fingerprint && photo.fingerprint === other.fingerprint) ||
          similarPhotoHashes(photo.perceptualHash, other.perceptualHash),
      )
    return earlier
      ? [
          {
            first: earlier,
            second: photo,
            exact: Boolean(photo.fingerprint && photo.fingerprint === earlier.fingerprint),
          },
        ]
      : []
  }),
)
function regenerate() {
  clearTimeout(summaryTimer)
  summary.value = suggestRecordSummary(props.source)
  summaryReady.value = Boolean(summary.value)
  summaryEdited.value = summarySourceChanged.value = summaryDismissed.value = false
}
watch(
  () => summarySignature(),
  () => {
    clearTimeout(summaryTimer)
    if (summaryDismissed.value && dismissedSummarySource === summarySignature()) return
    if (summaryReady.value && summaryEdited.value) {
      summarySourceChanged.value = true
      return
    }
    summaryReady.value = false
    summary.value = ''
    summaryDismissed.value = false
    if (open.value) summaryTimer = setTimeout(regenerate, 300)
  },
)
watch(open, (value) => {
  clearTimeout(summaryTimer)
  if (value && !summaryReady.value && !summaryDismissed.value)
    summaryTimer = setTimeout(regenerate, 300)
})
function discardSummary(body = props.source.body) {
  clearTimeout(summaryTimer)
  summaryReady.value = summaryEdited.value = summarySourceChanged.value = false
  summaryDismissed.value = true
  dismissedSummarySource = summarySignature(body)
  summary.value = ''
}
function confirmText(text: string, label: string) {
  if (props.disabled) return
  error.value = ''
  try {
    const next = appendConfirmedText(props.source.body, text, label)
    if (label === '摘要') discardSummary(next)
    emit('body', next)
    notice.value = label + '已确认加入正文，将随记录保存。'
    if (label !== '摘要') {
      ocrDone.value = false
      ocrText.value = ''
    }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '文字未能加入，请重试。'
  }
}
function adoptPlace(photo: PendingPhoto) {
  if (!photo.coordinates || props.disabled) return
  const place = (places.value[photo.id] ?? coordinateLabel(photo.coordinates)).trim()
  if (!place || place.length > 80) {
    error.value = '地点需填写 1 到 80 个字符。'
    return
  }
  emit('location', place)
  dismissed.value = [...dismissed.value, photo.id]
  notice.value = '地点已经由你确认，将随记录保存。'
}
function adoptDate(photo: PendingPhoto) {
  if (props.disabled || !photo.captureDate) return
  emit('date', photo.captureDate)
  notice.value = '拍摄日期已确认加入记录。'
}
function discardOcr() {
  ocrDone.value = false
  ocrText.value = ''
}
function cancelOcr() {
  ++generation
  controller?.abort()
  controller = undefined
  ocrBusy.value = false
  ocrProgress.value = '已取消文字识别，未保存识别内容。'
}
async function runOcr(blob: Blob | undefined, photo?: Media) {
  if (props.disabled || ocrBusy.value) return
  cancelOcr()
  const current = generation
  controller = new AbortController()
  const signal = controller.signal
  ocrBusy.value = true
  ocrDone.value = false
  ocrText.value = ''
  error.value = ''
  ocrProgress.value = '正在准备本机识别…'
  try {
    if (!blob && photo) {
      blob = props.pendingPhotos.find((item) => item.id === photo.id)?.file
      if (!blob) {
        const url = new URL(photo.url, location.href)
        if (url.origin !== location.origin) throw new Error('只允许读取本站照片。')
        const response = await fetch(url, { credentials: 'same-origin', signal, cache: 'no-store' })
        if (!response.ok) throw new Error('照片读取失败，请检查当前记录权限后重试。')
        blob = await response.blob()
      }
    }
    if (!blob || current !== generation) return
    const result = await recognizePhotoText(blob, {
      signal,
      language: language.value,
      onProgress: (value) => {
        if (current === generation) ocrProgress.value = value.label + ' · ' + value.percent + '%'
      },
    })
    if (current !== generation) return
    ocrText.value = result.text
    confidence.value = result.confidence
    ocrDone.value = true
    ocrProgress.value = result.text
      ? '识别完成，请检查并确认。'
      : '未识别到文字，请换清晰照片或先裁剪文字区域。'
  } catch (cause) {
    if (current === generation && !signal.aborted)
      error.value = cause instanceof Error ? cause.message : '文字识别失败，请重试。'
  } finally {
    if (current === generation) {
      ocrBusy.value = false
      controller = undefined
    }
  }
}
function fileOcr(event: Event) {
  const input = event.target as HTMLInputElement,
    file = input.files?.[0]
  input.value = ''
  if (!file) return
  sourceName.value = file.name
  void runOcr(file)
}
function existingOcr() {
  const photo = props.photos.find((item) => item.id === selectedPhoto.value)
  if (!photo) return
  sourceName.value = '当前记录第 ' + (props.photos.indexOf(photo) + 1) + ' 张照片'
  void runOcr(undefined, photo)
}
watch(
  () => props.photos.map((photo) => photo.id).join(','),
  () => {
    if (selectedPhoto.value && !props.photos.some((photo) => photo.id === selectedPhoto.value)) {
      selectedPhoto.value = ''
      cancelOcr()
      ocrDone.value = false
      ocrText.value = ''
    }
  },
)
onBeforeUnmount(() => {
  clearTimeout(summaryTimer)
  cancelOcr()
})
</script>

<template>
  <section class="smart-organization" aria-label="智能整理" @keydown="keyboard">
    <button
      ref="trigger"
      type="button"
      class="smart-toggle"
      :aria-expanded="open"
      :aria-controls="contentId"
      @click="open ? close() : (open = true)"
    >
      <Sparkles :size="17" aria-hidden="true" /><span
        >智能整理<small>照片线索 · 识别文字 · 记录摘要</small></span
      ><span>{{ open ? '收起' : '展开' }}</span>
    </button>
    <div v-if="open" :id="contentId" class="smart-content">
      <p class="field-hint">
        全部在本机处理，私密内容不发送到外部 AI。识别结果和摘要由你确认后才加入记录。
      </p>
      <section class="smart-section" aria-label="照片信息与重复检测">
        <h3>照片线索</h3>
        <p v-if="!pendingPhotos.length" class="field-hint">
          导入照片后自动读取拍摄时间、GPS，并检测当前待导入照片是否重复。
        </p>
        <p v-else-if="!hints.length" class="field-hint">
          照片未包含可读取的拍摄时间或 GPS，可手动填写日期和地点。
        </p>
        <div v-for="photo in hints" :key="photo.id" class="smart-hint">
          <strong>{{ photo.name }}</strong>
          <p v-if="photo.captureDate">拍摄时间：{{ photo.capturedAt || photo.captureDate }}</p>
          <button
            v-if="photo.captureDate"
            type="button"
            class="text-link"
            :disabled="disabled"
            @click="adoptDate(photo)"
          >
            确认采用此拍摄日期
          </button>
          <div v-if="photo.coordinates && !dismissed.includes(photo.id)" class="smart-place">
            <p>照片 GPS：{{ coordinateLabel(photo.coordinates) }}</p>
            <label class="field"
              ><span class="field-label">确认保存的地点</span
              ><input
                class="input"
                :value="places[photo.id] ?? coordinateLabel(photo.coordinates)"
                maxlength="80"
                :disabled="disabled"
                @input="places[photo.id] = ($event.target as HTMLInputElement).value"
            /></label>
            <p class="field-hint">可改成地点名称；仅确认后的文字会保存，不会自动反查地址。</p>
            <div class="smart-actions">
              <button type="button" class="button" :disabled="disabled" @click="adoptPlace(photo)">
                确认采用此地点</button
              ><button type="button" class="text-link" @click="dismissed.push(photo.id)">
                忽略此地点
              </button>
            </div>
          </div>
        </div>
        <p v-if="hints.some((photo) => photo.capturedAt)" class="field-hint">
          照片未注明时区时按照片原始时间显示。
        </p>
        <p v-for="pair in duplicates" :key="pair.second.id" class="smart-duplicate" role="status">
          {{ pair.exact ? '完全相同' : '疑似相似' }}：{{ pair.first.name }} 与
          {{ pair.second.name }}。可在照片列表中检查并移除，系统不会自动删除。
        </p>
        <p v-if="pendingPhotos.length && !duplicates.length" class="field-hint">
          当前 {{ pendingPhotos.length }} 张待导入照片未发现重复；相似检测仅供参考。
        </p>
      </section>
      <section class="smart-section" aria-label="票据菜单车票文字识别">
        <h3><ScanText :size="16" aria-hidden="true" />识别票据、菜单、车票</h3>
        <p class="field-hint">选择清晰照片，本机识别中英文。首次会从本站加载识别组件。</p>
        <label class="field"
          ><span class="field-label">识别语言</span
          ><AppSelect v-model="language" class="input" :disabled="ocrBusy || disabled"
            ><option value="chi_sim+eng">简体中文与英文</option>
            <option value="eng">英文</option></AppSelect
          ></label
        >
        <label class="field"
          ><span class="field-label">选择文字照片</span
          ><input
            type="file"
            :accept="IMAGE_ACCEPT"
            :disabled="ocrBusy || disabled"
            @change="fileOcr"
        /></label>
        <p class="field-hint">此处选择的照片只用于识别，不会自动加入记录附件。</p>
        <div v-if="photos.length" class="smart-existing">
          <label class="field"
            ><span class="field-label">从当前记录选择照片</span
            ><AppSelect v-model="selectedPhoto" class="input" :disabled="ocrBusy || disabled"
              ><option value="">请选择照片</option>
              <option v-for="(photo, index) in photos" :key="photo.id" :value="photo.id">
                第 {{ index + 1 }} 张照片
              </option></AppSelect
            ></label
          >
          <button
            type="button"
            class="button"
            :disabled="ocrBusy || disabled || !selectedPhoto"
            @click="existingOcr"
          >
            开始本机文字识别
          </button>
        </div>
        <p v-if="sourceName" class="field-hint">识别来源：{{ sourceName }}</p>
        <p v-if="ocrProgress" role="status" aria-live="polite">{{ ocrProgress }}</p>
        <button v-if="ocrBusy" type="button" class="button" @click="cancelOcr">取消识别</button>
        <div v-if="ocrDone && ocrText" class="smart-result">
          <label class="field"
            ><span class="field-label">识别结果 · 待确认（参考置信度 {{ confidence }}%）</span
            ><textarea v-model="ocrText" class="input" maxlength="10000" :disabled="disabled" />
          </label>
          <div class="smart-actions">
            <button
              type="button"
              class="button button-primary"
              :disabled="disabled || !ocrText.trim()"
              @click="confirmText(ocrText, '照片文字')"
            >
              确认将识别文字加入正文</button
            ><button type="button" class="text-link" @click="discardOcr">丢弃识别结果</button>
          </div>
        </div>
      </section>
      <section class="smart-section" aria-label="记录摘要预览">
        <h3>记录摘要</h3>
        <p class="field-hint">
          自动从现有文字提取原句，最多 180 字。可修改或丢弃，确认后加入正文。
        </p>
        <p v-if="!source.body.trim()" class="field-hint">
          先写一点正文，或确认加入识别文字，再生成摘要。
        </p>
        <template v-else-if="summaryReady">
          <p v-if="summarySourceChanged" class="field-hint" role="status">
            正文已变化，手动修改的摘要已保留；请核对后确认，或重新生成。
          </p>
          <label class="field"
            ><span class="field-label">候选摘要 · 待确认</span
            ><textarea
              v-model="summary"
              class="input"
              maxlength="180"
              :disabled="disabled"
              @input="summaryEdited = true"
            />
          </label>
          <div class="smart-actions">
            <button
              type="button"
              class="button button-primary"
              :disabled="disabled || !summary.trim()"
              @click="confirmText(summary, '摘要')"
            >
              确认将摘要加入正文</button
            ><button type="button" class="text-link" @click="discardSummary()">丢弃摘要</button>
          </div>
        </template>
        <button
          v-if="source.body.trim()"
          type="button"
          class="text-link"
          :disabled="disabled"
          @click="regenerate"
        >
          重新生成摘要
        </button>
      </section>
      <p v-if="error" class="error-text" role="alert">{{ error }}</p>
      <p v-if="notice" class="field-hint" role="status">{{ notice }}</p>
      <button type="button" class="text-link smart-close" @click="close">收起智能整理</button>
    </div>
  </section>
</template>

<style scoped>
.smart-organization {
  border: 1px solid var(--theme-line);
  border-radius: 14px;
  min-width: 0;
  background: var(--theme-surface);
}
.smart-toggle {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 54px;
  padding: 10px 12px;
  text-align: left;
  color: var(--theme-ink);
}
.smart-toggle > span:first-of-type {
  flex: 1;
  min-width: 0;
  font-weight: 600;
}
.smart-toggle small {
  display: block;
  margin-top: 3px;
  font-size: 11px;
  font-weight: 400;
  color: var(--theme-ink);
}
.smart-toggle > span:last-child {
  flex-shrink: 0;
  font-size: 12px;
}
.smart-content {
  display: grid;
  gap: 16px;
  padding: 0 12px 14px;
  min-width: 0;
  overflow-wrap: anywhere;
}
.smart-close {
  justify-self: start;
  min-height: 44px;
}
.smart-section {
  display: grid;
  gap: 10px;
  padding-top: 12px;
  border-top: 1px solid var(--theme-line);
  min-width: 0;
}
.smart-section h3 {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  font-weight: 600;
}
.smart-section p {
  font-size: 12px;
  line-height: 1.7;
}
.smart-hint,
.smart-place,
.smart-result {
  display: grid;
  gap: 8px;
  min-width: 0;
}
.smart-hint {
  padding: 10px;
  background: var(--theme-surface);
  border-radius: 10px;
  font-size: 12px;
}
.smart-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
}
.smart-actions .button {
  white-space: normal;
  text-align: center;
}
.smart-section button,
.smart-section select {
  min-height: 44px;
}
.smart-section .field {
  min-width: 0;
}
.smart-section input[type='file'] {
  width: 100%;
  max-width: 100%;
  font-size: 12px;
}
.smart-section textarea {
  min-height: 110px;
  width: 100%;
}
.smart-existing {
  display: flex;
  align-items: end;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
}
.smart-existing .field {
  flex: 1 1 160px;
}
.smart-duplicate {
  color: var(--theme-warning);
  background: var(--theme-surface-soft);
  padding: 10px;
  border-radius: 8px;
}
@media (max-width: 360px) {
  .smart-actions .button {
    width: 100%;
  }
  .smart-toggle small {
    font-size: 10px;
  }
}
</style>
