import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRenderer, h, reactive, ssrContextKey, type Ref } from 'vue'
import ProfileCoverEditor from './ProfileCoverEditor.vue'

const mocks = vi.hoisted(() => ({
  upload: vi.fn(),
  update: vi.fn(),
  prepare: vi.fn(),
  ask: vi.fn(),
  message: vi.fn(),
  changed: vi.fn(),
  auth: {
    user: {
      displayName: 'Xin',
      bio: '',
      avatarColor: 'sage',
      profileCoverMediaId: 'old-cover',
      profileCoverUrl: '/api/media/old-cover',
      profileCoverPosition: 70,
    },
  },
}))
vi.mock('../lib/api', () => ({
  api: { upload: mocks.upload, updateProfile: mocks.update },
  errorMessage: (error: Error) => error.message,
}))
vi.mock('../lib/image-upload', () => ({
  IMAGE_ACCEPT: 'image/*',
  prepareImageUpload: mocks.prepare,
}))
vi.mock('../stores/auth', () => ({ useAuthStore: () => mocks.auth }))
vi.mock('../stores/space', () => ({
  useSpaceStore: () => ({ message: mocks.message, changed: mocks.changed }),
}))
vi.mock('../stores/confirmation', () => ({ useConfirmationStore: () => ({ ask: mocks.ask }) }))
vi.mock('./BaseModal.vue', () => ({ default: {} }))
vi.mock('/images/forest.jpg', () => ({ default: '/images/forest.jpg' }))
const unmounts: (() => void)[] = []
const renderer = createRenderer<object, object>({
  patchProp: () => {},
  insert: () => {},
  remove: () => {},
  createElement: () => ({}),
  createText: () => ({}),
  createComment: () => ({}),
  setText: () => {},
  setElementText: () => {},
  parentNode: () => null,
  nextSibling: () => null,
})
type State = {
  position: Ref<number>
  changed: Ref<boolean>
  error: Ref<string>
  preview: Ref<string>
  busy: Ref<boolean>
  choose: (event: Event) => Promise<void>
  restore: () => void
  save: () => Promise<void>
  close: () => Promise<void>
}
function setup() {
  let state!: State
  const emit = vi.fn()
  const app = renderer.createApp({
    setup() {
      state = ProfileCoverEditor.setup!(reactive({ open: true, onClose: undefined }), {
        expose: () => {},
        emit,
      } as never) as unknown as State
      return () => h('div')
    },
  })
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount({})
  unmounts.push(() => app.unmount())
  return { state, emit }
}
beforeEach(() => {
  vi.clearAllMocks()
  mocks.auth.user = {
    displayName: 'Xin',
    bio: '',
    avatarColor: 'sage',
    profileCoverMediaId: 'old-cover',
    profileCoverUrl: '/api/media/old-cover',
    profileCoverPosition: 70,
  }
  mocks.ask.mockResolvedValue(false)
  mocks.update.mockResolvedValue(mocks.auth.user)
  mocks.changed.mockResolvedValue(undefined)
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:cover')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  unmounts.splice(0).forEach((unmount) => unmount())
  vi.restoreAllMocks()
})
describe('个人封面编辑', () => {
  it('加载已存焦点，恢复默认只在保存时解除引用', async () => {
    const { state } = setup()
    expect(state.position.value).toBe(70)
    expect(state.changed.value).toBe(false)
    state.restore()
    expect(state.preview.value).toBe('/images/forest.jpg')
    expect(mocks.update).not.toHaveBeenCalled()
    await state.save()
    expect(mocks.upload).not.toHaveBeenCalled()
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({ cover: { mediaId: null, position: 50 } }),
    )
  })
  it('选图只本地预览，保存失败后复用已上传媒体', async () => {
    const { state } = setup()
    const file = new File(['photo'], 'cover.png', { type: 'image/png' })
    mocks.prepare.mockResolvedValueOnce(file)
    await state.choose({ target: { files: [file], value: 'cover.png' } } as unknown as Event)
    expect(state.preview.value).toBe('blob:cover')
    expect(mocks.upload).not.toHaveBeenCalled()
    mocks.upload.mockResolvedValueOnce({ id: 'uploaded-cover' })
    mocks.update.mockRejectedValueOnce(new Error('保存失败'))
    await state.save()
    expect(state.error.value).toBe('保存失败')
    await state.save()
    expect(mocks.upload).toHaveBeenCalledOnce()
    expect(mocks.update).toHaveBeenLastCalledWith(
      expect.objectContaining({ cover: { mediaId: 'uploaded-cover', position: 50 } }),
    )
  })
  it('放弃确认取消保留编辑，无改动关闭不弹提示', async () => {
    const { state, emit } = setup()
    await state.close()
    expect(mocks.ask).not.toHaveBeenCalled()
    expect(emit).toHaveBeenCalledWith('close')
    emit.mockClear()
    state.position.value = 35
    await state.close()
    expect(mocks.ask).toHaveBeenCalledOnce()
    expect(emit).not.toHaveBeenCalled()
    mocks.ask.mockResolvedValueOnce(true)
    await state.close()
    expect(emit).toHaveBeenCalledWith('close')
  })
})
