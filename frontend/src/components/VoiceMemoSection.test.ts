import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createRenderer, h, nextTick, reactive, ssrContextKey, type Ref } from 'vue'
import VoiceMemoSection from './VoiceMemoSection.vue'
import type { VoiceMemo } from '../types'
import { allowEditorNavigation } from '../lib/unsaved-changes'

const mocks = vi.hoisted(() => ({
  upload: vi.fn(),
  remove: vi.fn(),
  ask: vi.fn(),
  getUserMedia: vi.fn(),
  stopTrack: vi.fn(),
}))
vi.mock('../lib/api', () => ({
  api: { uploadVoiceMemo: mocks.upload, deleteVoiceMemo: mocks.remove },
  errorMessage: (e: Error) => e.message,
}))
vi.mock('../stores/confirmation', () => ({ useConfirmationStore: () => ({ ask: mocks.ask }) }))
class Recorder {
  static instances: Recorder[] = []
  static isTypeSupported() {
    return true
  }
  state = 'inactive'
  mimeType = 'audio/webm;codecs=opus'
  onstop: (() => void) | null = null
  ondataavailable: ((e: { data: Blob }) => void) | null = null
  onerror: (() => void) | null = null
  constructor() {
    Recorder.instances.push(this)
  }
  start() {
    this.state = 'recording'
  }
  stop() {
    this.state = 'inactive'
    this.ondataavailable?.({ data: new Blob(['recorded audio'], { type: this.mimeType }) })
    this.onstop?.()
  }
}
const renderer = createRenderer<object, object>({
  patchProp() {},
  insert() {},
  remove() {},
  createElement: () => ({}),
  createText: () => ({}),
  createComment: () => ({}),
  setText() {},
  setElementText() {},
  parentNode: () => null,
  nextSibling: () => null,
})
interface State {
  acquiring: Ref<boolean>
  recording: Ref<boolean>
  saving: Ref<boolean>
  preview: Ref<Blob | undefined>
  previewUrl: Ref<string>
  error: Ref<string>
  player: Ref<HTMLAudioElement | undefined>
  startRecording(): Promise<void>
  stopRecording(): void
  cancelPreview(): void
  selectAudio(event: Event): void
  saveBlob(blob: Blob, name: string): Promise<void>
  removeMemo(): Promise<void>
}
const unmounts: (() => void)[] = []
function mount(extra = {}) {
  const props = reactive({ postId: 1, canRecord: true, memos: [] as VoiceMemo[], ...extra })
  const emit = vi.fn()
  let state!: State
  const app = renderer.createApp({
    setup() {
      state = VoiceMemoSection.setup!(
        props as never,
        { expose() {}, emit } as never,
      ) as unknown as State
      return () => h('div')
    },
  })
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount({})
  const unmount = () => app.unmount()
  unmounts.push(unmount)
  return { state, props, emit, unmount }
}
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((yes) => {
    resolve = yes
  })
  return { resolve, promise }
}
function selected(state: State, file: File) {
  state.selectAudio({ target: { files: [file], value: 'file' } } as unknown as Event)
}
beforeEach(() => {
  vi.clearAllMocks()
  Recorder.instances = []
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: mocks.getUserMedia } })
  vi.stubGlobal('MediaRecorder', Recorder)
  mocks.getUserMedia.mockResolvedValue({ getTracks: () => [{ stop: mocks.stopTrack }] })
  mocks.upload.mockResolvedValue({ id: 1 })
  mocks.remove.mockResolvedValue(undefined)
  mocks.ask.mockResolvedValue(true)
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:preview')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
})
afterEach(() => {
  unmounts.splice(0).forEach((fn) => fn())
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('点击录制前不申请麦克风，停止后只生成本机试听', async () => {
  const { state } = mount()
  expect(mocks.getUserMedia).not.toHaveBeenCalled()
  await state.startRecording()
  expect(state.recording.value).toBe(true)
  state.stopRecording()
  expect(mocks.stopTrack).toHaveBeenCalledOnce()
  expect(state.preview.value?.size).toBeGreaterThan(0)
  expect(state.previewUrl.value).toBe('blob:preview')
  expect(mocks.upload).not.toHaveBeenCalled()
})
it('选择已有音频也等待明确保存，上传保留所属补充和文件名', async () => {
  const { state, emit } = mount({ contributionId: 8 })
  const file = new File(['audio'], '回忆.wav', { type: 'audio/wav' })
  selected(state, file)
  expect(mocks.upload).not.toHaveBeenCalled()
  expect(state.preview.value).toBe(file)
  await state.saveBlob(file, file.name)
  expect(mocks.upload).toHaveBeenCalledWith(
    1,
    expect.objectContaining({ name: '回忆.wav', type: 'audio/wav' }),
    8,
  )
  expect(state.preview.value).toBeUndefined()
  expect(emit).toHaveBeenCalledWith('refresh')
  expect(emit).toHaveBeenCalledWith('busy', true)
  expect(emit).toHaveBeenCalledWith('busy', false)
})
it('取消试听释放对象 URL 且从不上传', () => {
  const { state } = mount()
  selected(state, new File(['audio'], 'x.wav', { type: 'audio/wav' }))
  state.cancelPreview()
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview')
  expect(state.preview.value).toBeUndefined()
  expect(mocks.upload).not.toHaveBeenCalled()
})
it('关闭组件后迟到的麦克风授权立即停止并且不能启动录音', async () => {
  const pending = deferred<MediaStream>()
  mocks.getUserMedia.mockReturnValue(pending.promise)
  const { state, unmount } = mount()
  const start = state.startRecording()
  unmount()
  pending.resolve({ getTracks: () => [{ stop: mocks.stopTrack }] } as unknown as MediaStream)
  await start
  expect(mocks.stopTrack).toHaveBeenCalledOnce()
  expect(Recorder.instances).toHaveLength(0)
})
it('麦克风授权等待期间重复点击只申请一次，取消后丢弃迟到结果', async () => {
  const pending = deferred<MediaStream>()
  mocks.getUserMedia.mockReturnValue(pending.promise)
  const { state } = mount()
  const start = state.startRecording()
  await state.startRecording()
  expect(mocks.getUserMedia).toHaveBeenCalledOnce()
  state.cancelPreview()
  pending.resolve({ getTracks: () => [{ stop: mocks.stopTrack }] } as unknown as MediaStream)
  await start
  expect(mocks.stopTrack).toHaveBeenCalledOnce()
  expect(Recorder.instances).toHaveLength(0)
})
it('切换记录或失去录制权限时停止麦克风并丢弃预览', async () => {
  const { state, props } = mount()
  await state.startRecording()
  props.postId = 2
  await nextTick()
  expect(state.recording.value).toBe(false)
  expect(mocks.stopTrack).toHaveBeenCalled()
  expect(state.preview.value).toBeUndefined()
  selected(state, new File(['audio'], 'x.wav', { type: 'audio/wav' }))
  props.canRecord = false
  await nextTick()
  expect(state.preview.value).toBeUndefined()
})
it('录制到三分钟自动停止，只保留试听', async () => {
  vi.useFakeTimers()
  const { state } = mount()
  await state.startRecording()
  vi.advanceTimersByTime(180300)
  expect(state.recording.value).toBe(false)
  expect(state.previewUrl.value).toBe('blob:preview')
  expect(mocks.stopTrack).toHaveBeenCalled()
  expect(mocks.upload).not.toHaveBeenCalled()
})
it('麦克风拒绝后有错误提示且能选择文件', async () => {
  mocks.getUserMedia.mockRejectedValue(new Error('NotAllowedError'))
  const { state } = mount()
  await state.startRecording()
  expect(state.error.value).toContain('麦克风')
  expect(state.acquiring.value).toBe(false)
  selected(state, new File(['audio'], 'x.wav', { type: 'audio/wav' }))
  expect(state.preview.value).toBeDefined()
})
it('过大文件不生成试听也不上传', () => {
  const { state } = mount()
  selected(
    state,
    new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'large.wav', { type: 'audio/wav' }),
  )
  expect(state.error.value).toContain('5 MB')
  expect(state.preview.value).toBeUndefined()
  expect(mocks.upload).not.toHaveBeenCalled()
})
it('保存失败保留试听供主动重试，重复点击不产生第二个上传', async () => {
  const pending = deferred<unknown>()
  mocks.upload.mockReturnValue(pending.promise)
  const { state } = mount()
  const file = new File(['audio'], 'x.wav', { type: 'audio/wav' })
  selected(state, file)
  const save = state.saveBlob(file, file.name)
  await state.saveBlob(file, file.name)
  expect(mocks.upload).toHaveBeenCalledOnce()
  pending.resolve({ id: 1 })
  await save
  selected(state, file)
  mocks.upload.mockRejectedValue(new Error('网络断开'))
  await state.saveBlob(file, file.name)
  expect(state.error.value).toBe('网络断开')
  expect(state.preview.value).toBe(file)
})
it('删除使用现有确认框，取消不删除，同意后刷新', async () => {
  const memo = { id: 3, postId: 1, contributionId: null, canDelete: true } as unknown as VoiceMemo
  const { state, emit } = mount({ memos: [memo] })
  mocks.ask.mockResolvedValueOnce(false)
  await state.removeMemo()
  expect(mocks.remove).not.toHaveBeenCalled()
  await state.removeMemo()
  expect(mocks.remove).toHaveBeenCalledWith(1, 3)
  expect(emit).toHaveBeenCalledWith('refresh')
})
it('非作者不能录制保存或删除', async () => {
  const { state } = mount({ canRecord: false })
  await state.startRecording()
  await state.saveBlob(new Blob(['x']), 'x.wav')
  await state.removeMemo()
  expect(mocks.getUserMedia).not.toHaveBeenCalled()
  expect(mocks.upload).not.toHaveBeenCalled()
  expect(mocks.remove).not.toHaveBeenCalled()
})
it('关闭组件明确停止播放器并清空音频来源', () => {
  const { state, unmount } = mount()
  const pause = vi.fn(),
    removeAttribute = vi.fn(),
    load = vi.fn()
  state.player.value = { pause, removeAttribute, load } as unknown as HTMLAudioElement
  unmount()
  expect(pause).toHaveBeenCalled()
  expect(removeAttribute).toHaveBeenCalledWith('src')
  expect(load).toHaveBeenCalled()
})

it('录制期间阻止离开，试听内容需确认，放弃后解除保护', async () => {
  const { state, emit } = mount({ collapseEmpty: true })
  await state.startRecording()
  expect(emit).toHaveBeenCalledWith('busy', true)
  const ask = vi.fn().mockResolvedValue(false)
  expect(await allowEditorNavigation(ask)).toBe(false)
  expect(ask).not.toHaveBeenCalled()
  state.stopRecording()
  await nextTick()
  expect(emit).toHaveBeenCalledWith('dirty', true)
  expect(await allowEditorNavigation(ask)).toBe(false)
  expect(ask).toHaveBeenCalledOnce()
  state.cancelPreview()
  expect(emit).toHaveBeenCalledWith('dirty', false)
  expect(await allowEditorNavigation(ask)).toBe(true)
})
