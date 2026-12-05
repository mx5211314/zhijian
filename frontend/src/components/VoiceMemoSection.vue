<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { Mic, Square, Trash2, Upload } from '@lucide/vue'
import { api, errorMessage } from '../lib/api'
import { useConfirmationStore } from '../stores/confirmation'
import type { VoiceMemo } from '../types'
import { registerUnsavedEditor } from '../lib/unsaved-changes'

const props = defineProps<{
  postId: number
  contributionId?: number
  memos: VoiceMemo[]
  canRecord: boolean
  collapseEmpty?: boolean
}>()
const emit = defineEmits<{ refresh: []; busy: [value: boolean]; dirty: [value: boolean] }>()
const confirmation = useConfirmationStore()
const memo = computed(() =>
  props.memos.find((item) => (item.contributionId ?? null) === (props.contributionId ?? null)),
)
const recorderSupported =
  typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia
const acceptedTypes =
  'audio/webm,audio/ogg,audio/mp4,audio/wav,audio/mpeg,.m4a,.mp3,.wav,.ogg,.webm'
const fileInput = ref<HTMLInputElement>()
const player = ref<HTMLAudioElement>()
const previewUrl = ref('')
const recording = ref(false),
  acquiring = ref(false),
  stopping = ref(false),
  saving = ref(false),
  elapsed = ref(0),
  error = ref(''),
  selectedName = ref('')
let stream: MediaStream | undefined,
  recorder: MediaRecorder | undefined,
  chunks: BlobPart[] = [],
  timer: ReturnType<typeof setInterval> | undefined,
  startedAt = 0
let generation = 0,
  disposed = false
const preview = ref<Blob>()
const recorderOpen = ref(false)
const working = computed(() => saving.value || acquiring.value || recording.value || stopping.value)
watch(working, (value) => emit('busy', value), { flush: 'sync' })
watch(preview, (value) => emit('dirty', !!value), { flush: 'sync' })
const unregister = registerUnsavedEditor({ active: () => props.canRecord, dirty: () => !!preview.value, busy: () => working.value, snapshot: () => String(generation) + ':' + (previewUrl.value || '') })
function stopPlayback() {
  player.value?.pause()
  player.value?.removeAttribute('src')
  player.value?.load()
}
function revokePreview() {
  if (previewUrl.value) {
    stopPlayback()
    URL.revokeObjectURL(previewUrl.value)
  }
  previewUrl.value = ''
}
function disposeRecording(discard = true) {
  generation++
  acquiring.value = false
  stopping.value = false
  if (timer) clearInterval(timer)
  timer = undefined
  if (recorder) {
    recorder.onstop = null
    recorder.ondataavailable = null
    recorder.onerror = null
    if (recorder.state !== 'inactive') recorder.stop()
  }
  stream?.getTracks().forEach((track) => track.stop())
  stream = undefined
  recorder = undefined
  recording.value = false
  if (discard) {
    chunks = []
    preview.value = undefined
    revokePreview()
  }
}
function leavePage() {
  stopPlayback()
  disposeRecording()
}
function beforeUnload(event: BeforeUnloadEvent) {
  if (working.value || preview.value) { event.preventDefault(); event.returnValue = '' }
}
if (typeof window !== 'undefined') window.addEventListener('pagehide', leavePage)
if (typeof window !== 'undefined') window.addEventListener('beforeunload', beforeUnload)
onBeforeUnmount(() => {
  unregister()
  disposed = true
  leavePage()
  if (typeof window !== 'undefined') window.removeEventListener('pagehide', leavePage)
  if (typeof window !== 'undefined') window.removeEventListener('beforeunload', beforeUnload)
  emit('busy', false)
  emit('dirty', false)
})
watch(
  () => [props.postId, props.contributionId, props.canRecord],
  () => disposeRecording(),
)
async function startRecording() {
  if (
    !props.canRecord ||
    acquiring.value ||
    stopping.value ||
    recording.value ||
    saving.value ||
    memo.value ||
    disposed
  )
    return
  if (!recorderSupported) {
    error.value = '当前浏览器不支持直接录音，请选择已有音频。'
    return
  }
  error.value = ''
  const serial = ++generation
  acquiring.value = true
  try {
    const acquired = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    })
    if (disposed || generation !== serial || !props.canRecord) {
      acquired.getTracks().forEach((track) => track.stop())
      return
    }
    stream = acquired
    const type = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find((value) =>
      MediaRecorder.isTypeSupported(value),
    )
    recorder = type ? new MediaRecorder(stream, { mimeType: type }) : new MediaRecorder(stream)
    const currentRecorder = recorder
    chunks = []
    recorder.ondataavailable = (event) => {
      if (!disposed && generation === serial && event.data.size) chunks.push(event.data)
    }
    recorder.onerror = () => {
      error.value = '录音没有完成，请检查麦克风后重试。'
      disposeRecording()
    }
    recorder.onstop = () => {
      if (disposed || generation !== serial) return
      stopping.value = false
      const blob = new Blob(chunks, {
        type: currentRecorder.mimeType || type || 'application/octet-stream',
      })
      chunks = []
      if (!blob.size) {
        error.value = '没有录到音频，请重试。'
        return
      }
      if (blob.size > 5 * 1024 * 1024) {
        error.value = '录音超过 5 MB，请缩短后重录。'
        return
      }
      preview.value = blob
      selectedName.value =
        'voice-memo.' +
        (blob.type.includes('ogg') ? 'ogg' : blob.type.includes('mp4') ? 'm4a' : 'webm')
      revokePreview()
      previewUrl.value = URL.createObjectURL(blob)
    }
    startedAt = Date.now()
    elapsed.value = 0
    recording.value = true
    recorder.start(1000)
    timer = setInterval(() => {
      elapsed.value = Math.floor((Date.now() - startedAt) / 1000)
      if (elapsed.value >= 180) stopRecording()
    }, 300)
  } catch {
    if (disposed || generation !== serial) return
    error.value = '无法访问麦克风，请检查浏览器权限，或选择已有音频。'
    disposeRecording()
  } finally {
    if (generation === serial) acquiring.value = false
  }
}
function stopRecording() {
  if (timer) clearInterval(timer)
  timer = undefined
  recording.value = false
  if (recorder && recorder.state !== 'inactive') {
    stopping.value = true
    recorder.stop()
  }
  stream?.getTracks().forEach((track) => track.stop())
  stream = undefined
}
function cancelPreview() {
  disposeRecording()
  error.value = ''
}
async function redoRecording() {
  if (saving.value || acquiring.value || stopping.value || recording.value) return
  cancelPreview()
  await startRecording()
}
function formatTime(seconds: number) {
  return (
    Math.floor(seconds / 60)
      .toString()
      .padStart(2, '0') +
    ':' +
    (seconds % 60).toString().padStart(2, '0')
  )
}
async function saveBlob(blob: Blob, name: string) {
  if (
    saving.value ||
    acquiring.value ||
    stopping.value ||
    recording.value ||
    !props.canRecord ||
    memo.value ||
    disposed
  )
    return
  if (blob.size <= 0 || blob.size > 5 * 1024 * 1024) {
    error.value = '音频文件须大于 0 且不超过 5 MB。'
    return
  }
  saving.value = true
  error.value = ''
  try {
    const file = new File([blob], name, { type: blob.type })
    await api.uploadVoiceMemo(props.postId, file, props.contributionId)
    if (!disposed) {
      cancelPreview()
      emit('refresh')
    }
  } catch (cause) {
    if (!disposed) error.value = errorMessage(cause)
  } finally {
    saving.value = false
  }
}
function selectAudio(event: Event) {
  const input = event.target as HTMLInputElement,
    file = input.files?.[0]
  input.value = ''
  if (
    !file ||
    saving.value ||
    acquiring.value ||
    stopping.value ||
    recording.value ||
    !props.canRecord
  )
    return
  if (file.size <= 0 || file.size > 5 * 1024 * 1024) {
    error.value = '音频文件须大于 0 且不超过 5 MB。'
    return
  }
  error.value = ''
  revokePreview()
  preview.value = file
  selectedName.value = file.name || 'voice-memo'
  previewUrl.value = URL.createObjectURL(file)
}
async function removeMemo() {
  if (!memo.value?.canDelete || saving.value) return
  if (
    !(await confirmation.ask({
      title: '删除语音手记',
      message: '删除后无法恢复，文字和照片会保留。当天已用的保存次数不会返还。',
      confirmLabel: '删除语音',
      tone: 'danger',
    }))
  )
    return
  if (disposed || !memo.value?.canDelete || saving.value) return
  saving.value = true
  error.value = ''
  try {
    await api.deleteVoiceMemo(props.postId, memo.value.id)
    emit('refresh')
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <section
    v-if="memo || canRecord || error"
    class="voice-memo mt-3"
    :aria-label="contributionId == null ? '主记录语音手记' : '补充语音手记'"
  >
    <div v-if="memo" class="flex flex-wrap items-center gap-2">
      <span class="field-hint flex items-center gap-1"
        ><Mic :size="13" />{{ memo.author.displayName }}的语音</span
      >
      <audio
        ref="player"
        :key="memo.id"
        class="voice-player"
        controls
        preload="none"
        :src="memo.audioUrl"
        :aria-label="memo.author.displayName + '的语音手记'"
        @error="
          !disposed && (error = '这段语音暂时无法播放，可能已删除或权限发生变化，请重新打开记录。')
        "
      />
      <button
        v-if="memo.canDelete"
        class="icon-button !size-7"
        type="button"
        :disabled="saving"
        aria-label="删除语音手记"
        @click="removeMemo"
      >
        <Trash2 :size="13" />
      </button>
    </div>
    <details v-else-if="canRecord" class="voice-addition" :open="!collapseEmpty || recorderOpen || working || !!preview" @toggle="recorderOpen = ($event.target as HTMLDetailsElement).open">
      <summary v-show="collapseEmpty" @click="(working || !!preview) && $event.preventDefault()">添加语音</summary>
      <div v-if="acquiring" class="flex items-center gap-2">
        <span class="field-hint" role="status">等待麦克风授权…</span
        ><button class="text-link" type="button" @click="cancelPreview">取消录音</button>
      </div>
      <p v-else-if="stopping" class="field-hint" role="status">正在生成本机试听…</p>
      <div v-else-if="recording" class="flex flex-wrap items-center gap-2">
        <span class="field-hint tabular-nums" role="timer" aria-live="off"
          >正在录制 {{ formatTime(elapsed) }} / 03:00</span
        >
        <button class="button button-small button-primary" type="button" @click="stopRecording">
          <Square :size="13" />停止并试听
        </button>
        <button class="button button-small" type="button" @click="cancelPreview">取消</button>
      </div>
      <div v-else-if="previewUrl && preview" class="flex flex-wrap items-center gap-2">
        <audio
          ref="player"
          class="voice-player"
          controls
          preload="metadata"
          :src="previewUrl"
          aria-label="试听尚未保存的语音"
        />
        <button
          class="button button-small button-primary"
          type="button"
          :disabled="saving"
          @click="saveBlob(preview, selectedName)"
        >
          <Upload :size="13" />{{ saving ? '正在保存…' : '保存语音' }}
        </button>
        <button class="button button-small" type="button" :disabled="saving || acquiring || stopping" @click="redoRecording">
          <Mic :size="13" />重新录制
        </button>
        <button class="button button-small" type="button" :disabled="saving" @click="cancelPreview">
          <Trash2 :size="13" />放弃这段
        </button>
      </div>
      <div v-else class="flex flex-wrap items-center gap-3">
        <button class="text-link" type="button" :disabled="saving" @click="startRecording">
          <Mic :size="14" />录一段语音
        </button>
        <span class="field-hint">最长 3 分钟，5 MB 内；录好后试听并手动保存</span>
        <input
          ref="fileInput"
          class="hidden"
          type="file"
          :accept="acceptedTypes"
          aria-label="选择语音文件"
          @change="selectAudio"
        />
        <button class="text-link" type="button" :disabled="saving" @click="fileInput?.click()">
          <Upload :size="13" />选择音频
        </button>
      </div>
    </details>
    <p v-if="error" class="error-text mt-2" role="alert">{{ error }}</p>
  </section>
</template>

<style scoped>
.voice-player {
  width: min(100%, 280px);
  height: 36px;
}
</style>
