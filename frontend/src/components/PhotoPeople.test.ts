import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRenderer, h, nextTick, ssrContextKey, type Ref } from 'vue'
import type { PhotoPeopleDetail } from '../lib/photo-people'
import type { StoryPhoto } from '../types'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  add: vi.fn(),
  confirm: vi.fn(),
  remove: vi.fn(),
  story: vi.fn(),
}))
vi.mock('../lib/photo-people', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/photo-people')>()),
  photoPeople: mocks,
}))
vi.mock('../lib/api', () => ({ errorMessage: (cause: Error) => cause.message }))
import PhotoPeople from './PhotoPeople.vue'

type State = {
  detail: Ref<PhotoPeopleDetail | undefined>
  visible: Ref<boolean>
  detailsOpen: Ref<boolean>
  showDetails: Ref<boolean>
  selectedTagId: Ref<number | undefined>
  busy: Ref<boolean>
  error: Ref<string>
  point: Ref<{ x: number; y: number } | undefined>
  mode: Ref<'member' | 'name'>
  name: Ref<string>
  memberId: Ref<string>
  storyDraft: Ref<string>
  storyRevision: Ref<number>
  editingStory: Ref<boolean>
  load: () => Promise<void>
  add: () => Promise<void>
  mutate: (action: () => Promise<PhotoPeopleDetail>) => Promise<boolean>
  editStory: () => void
  saveStory: () => Promise<void>
}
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
const photo: StoryPhoto = {
  id: 'first',
  postId: 5,
  postTitle: '海边',
  url: '/api/media/first',
  width: 800,
  height: 600,
  uploader: { id: 1, displayName: '拍照的人' },
}
const initial = (revision = 0): PhotoPeopleDetail => ({
  mediaId: 'first',
  circleId: 7,
  tags: [],
  members: [{ userId: 2, name: '小林' }],
  story: '左边是小林',
  revision,
  canAdd: true,
  canEditStory: true,
})
const cleanups: (() => void)[] = []
function setup() {
  let state!: State
  const emit = vi.fn()
  const app = renderer.createApp({
    setup() {
      state = PhotoPeople.setup!(
        { photo } as never,
        { expose: () => {}, emit } as never,
      ) as unknown as State
      return () => h('div')
    },
  })
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount({})
  const close = () => app.unmount()
  cleanups.push(close)
  return { state, emit, close }
}
async function flush() {
  await Promise.resolve()
  await nextTick()
  await Promise.resolve()
  await nextTick()
}
beforeEach(() => {
  vi.clearAllMocks()
  mocks.get.mockResolvedValue(initial())
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  vi.stubGlobal('localStorage', { getItem: vi.fn(() => null), setItem: vi.fn() })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  cleanups.splice(0).forEach((close) => close())
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('照片人物编辑状态', () => {
  it('空照片默认收起说明区，已有标记或说明时自动展开', async () => {
    const empty = { ...initial(), story: '' }
    mocks.get.mockResolvedValueOnce(empty)
    const { state } = setup()
    await flush()
    expect(state.showDetails.value).toBe(false)
    state.detailsOpen.value = true
    expect(state.showDetails.value).toBe(true)
    state.detailsOpen.value = false

    mocks.get.mockResolvedValueOnce({
      ...empty,
      tags: [
        {
          id: 9,
          x: 5000,
          y: 5000,
          name: '小林',
          state: 'CONFIRMED',
          canConfirm: false,
          canRemove: true,
        },
      ],
    })
    await state.load()
    expect(state.showDetails.value).toBe(true)

    mocks.get.mockResolvedValueOnce(empty)
    await state.load()
    expect(state.showDetails.value).toBe(false)
    mocks.get.mockResolvedValueOnce({ ...empty, story: '左边是小林' })
    await state.load()
    expect(state.showDetails.value).toBe(true)
  })

  it('切图卸载后中止请求，迟到的旧人物不再写入或触发事件', async () => {
    let finish!: (value: PhotoPeopleDetail) => void
    mocks.get.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    const { state, emit, close } = setup()
    const signal = mocks.get.mock.calls[0]![1] as AbortSignal
    close()
    expect(signal.aborted).toBe(true)
    finish(initial())
    await flush()
    expect(state.detail.value).toBeUndefined()
    expect(emit).not.toHaveBeenCalledWith('changed')
  })
  it('错误时保留合照说明输入，显式重新载入更新版本后可重试', async () => {
    const { state } = setup()
    await flush()
    state.editStory()
    state.storyDraft.value = '我还记得那天'
    mocks.story.mockRejectedValueOnce(new Error('说明已被其他人更新'))
    await state.saveStory()
    expect(state.storyDraft.value).toBe('我还记得那天')
    expect(state.editingStory.value).toBe(true)
    mocks.get.mockResolvedValueOnce(initial(2))
    await state.load()
    expect(state.storyRevision.value).toBe(2)
    mocks.story.mockResolvedValueOnce({ ...initial(3), story: '我还记得那天' })
    await state.saveStory()
    expect(mocks.story).toHaveBeenLastCalledWith(
      'first',
      { story: '我还记得那天', revision: 2 },
      expect.any(AbortSignal),
    )
    expect(state.editingStory.value).toBe(false)
  })
  it('保存期间只允许一个写请求，失败保留选点与称呼', async () => {
    const { state, emit } = setup()
    await flush()
    state.point.value = { x: 2000, y: 4500 }
    state.mode.value = 'name'
    state.name.value = ' 小姨 '
    let fail!: (cause: Error) => void
    mocks.add.mockReturnValueOnce(
      new Promise((_, reject) => {
        fail = reject
      }),
    )
    const saving = state.add()
    await state.add()
    expect(mocks.add).toHaveBeenCalledTimes(1)
    expect(state.busy.value).toBe(true)
    expect(emit).toHaveBeenCalledWith('busy', true)
    fail(new Error('连接中断'))
    await saving
    expect(state.point.value).toEqual({ x: 2000, y: 4500 })
    expect(state.name.value).toBe(' 小姨 ')
    expect(state.error.value).toBe('连接中断')
    mocks.add.mockResolvedValueOnce(initial())
    await state.add()
    expect(mocks.add).toHaveBeenLastCalledWith(
      'first',
      { x: 2000, y: 4500, name: '小姨' },
      expect.any(AbortSignal),
    )
    expect(state.point.value).toBeUndefined()
  })
  it('权限失效清空人物并通知大图停止显示照片', async () => {
    const { state, emit } = setup()
    await flush()
    await state.mutate(() =>
      Promise.reject({ isAxiosError: true, response: { status: 404 }, message: '已无权限' }),
    )
    expect(state.detail.value).toBeUndefined()
    expect(emit).toHaveBeenCalledWith('unavailable')
  })
})
