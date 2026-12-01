import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRenderer, h, nextTick, reactive, ssrContextKey, type Ref } from 'vue'
import CircleAlbum from './CircleAlbum.vue'
import type { CirclePhoto, CirclePhotoPage } from '../types'

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  space: vi.fn(),
  people: vi.fn(),
  peoplePhotos: vi.fn(),
}))
vi.mock('../lib/photo-people', () => ({
  photoPeople: { people: mocks.people, photos: mocks.peoplePhotos },
  personValue: (person: { userId?: number; name: string }) =>
    person.userId ? 'user:' + person.userId : 'name:' + person.name,
}))
vi.mock('../lib/api', () => ({
  api: { circlePhotos: mocks.list },
  errorMessage: (error: Error) => error.message,
}))
vi.mock('../stores/space', () => ({ useSpaceStore: mocks.space }))
vi.mock('./EmptyState.vue', () => ({ default: {} }))

type State = {
  photos: Ref<CirclePhoto[]>
  period: Ref<'all' | 'month' | 'undated'>
  month: Ref<string>
  inputSearch: Ref<string>
  cursor: Ref<string | undefined>
  retryMore: Ref<boolean>
  selectedPerson: Ref<string>
  pendingMine: Ref<boolean>
  error: Ref<string>
  load: (more?: boolean) => Promise<void>
  searchStories: () => void
  clearFilters: () => void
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
const closes: (() => void)[] = []
let space: { refreshKey: number; photoViewer?: { items: { id: string }[] } }
function page(ids: string[], nextCursor?: string): CirclePhotoPage {
  return {
    items: ids.map((id) => ({
      id,
      url: '/api/media/' + id,
      width: 1,
      height: 1,
      postId: 9,
      postTitle: '夏天的故事',
      uploader: { id: 1, displayName: '朋友' },
      createdAt: '2026-11-25T08:00:00',
      occurredOn: '2018-08-16',
    })),
    nextCursor,
  }
}
function setup() {
  const props = reactive({ circleId: 7 })
  let state!: State
  const app = renderer.createApp({
    setup() {
      state = CircleAlbum.setup!(props, { expose: () => {} } as never) as unknown as State
      return () => h('div')
    },
  })
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount({})
  closes.push(() => app.unmount())
  return { state, props }
}
async function flush() {
  await Promise.resolve()
  await nextTick()
  await Promise.resolve()
  await nextTick()
}
beforeEach(() => {
  vi.clearAllMocks()
  space = reactive({ refreshKey: 0 })
  mocks.space.mockReturnValue(space)
  mocks.list.mockResolvedValue(page([]))
  mocks.people.mockResolvedValue([])
  mocks.peoplePhotos.mockResolvedValue(page([]))
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  closes.splice(0).forEach((close) => close())
  vi.restoreAllMocks()
})

describe('相册筛选与分页', () => {
  it('人物和待本人确认叠加原有月份筛选，切条件不使用旧游标', async () => {
    const { state } = setup()
    await flush()
    mocks.peoplePhotos.mockResolvedValueOnce(page(['friend'], 'person-edge'))
    state.selectedPerson.value = 'user:12'
    await flush()
    expect(mocks.peoplePhotos).toHaveBeenLastCalledWith(
      7,
      { userId: 12, month: undefined, search: undefined, pendingMine: false },
      undefined,
      expect.any(AbortSignal),
    )
    expect(state.photos.value.map((photo) => photo.id)).toEqual(['friend'])
    mocks.peoplePhotos.mockResolvedValueOnce(page(['pending']))
    state.pendingMine.value = true
    state.period.value = 'month'
    state.month.value = '2018-08'
    await flush()
    expect(mocks.peoplePhotos).toHaveBeenLastCalledWith(
      7,
      { userId: 12, month: '2018-08', search: undefined, pendingMine: true },
      undefined,
      expect.any(AbortSignal),
    )
    expect(state.cursor.value).toBeUndefined()
    state.clearFilters()
    await flush()
    expect(state.selectedPerson.value).toBe('')
    expect(state.pendingMine.value).toBe(false)
    expect(mocks.list).toHaveBeenLastCalledWith(7, undefined, expect.any(AbortSignal), {
      month: undefined,
      search: undefined,
    })
  })
  it('发生月份和故事搜索交给服务端，切条件清空照片和游标', async () => {
    mocks.list.mockResolvedValueOnce(page(['old'], 'old-page'))
    const { state } = setup()
    await flush()
    state.month.value = '2018-08'
    state.period.value = 'month'
    mocks.list.mockResolvedValueOnce(page(['summer']))
    await flush()
    expect(mocks.list).toHaveBeenLastCalledWith(7, undefined, expect.any(AbortSignal), {
      month: '2018-08',
      search: undefined,
    })
    expect(state.photos.value.map((photo) => photo.id)).toEqual(['summer'])
    state.inputSearch.value = ' 夏天 '
    state.searchStories()
    await flush()
    expect(mocks.list).toHaveBeenLastCalledWith(7, undefined, expect.any(AbortSignal), {
      month: '2018-08',
      search: '夏天',
    })
    expect(state.cursor.value).toBeUndefined()
  })

  it('下一页失败保留原页和筛选，重试原游标并去重', async () => {
    mocks.list.mockResolvedValueOnce(page(['first'], 'edge'))
    const { state } = setup()
    await flush()
    mocks.list.mockRejectedValueOnce(new Error('临时断网'))
    await state.load(true)
    expect(state.retryMore.value).toBe(true)
    expect(state.photos.value.map((photo) => photo.id)).toEqual(['first'])
    expect(state.cursor.value).toBe('edge')
    mocks.list.mockResolvedValueOnce(page(['first', 'second']))
    await state.load(state.retryMore.value)
    expect(mocks.list).toHaveBeenLastCalledWith(7, 'edge', expect.any(AbortSignal), {
      month: undefined,
      search: undefined,
    })
    expect(state.photos.value.map((photo) => photo.id)).toEqual(['first', 'second'])
  })

  it('切条件或圈子后，迟到的照片不会覆盖当前结果', async () => {
    const { state, props } = setup()
    await flush()
    let finish!: (result: CirclePhotoPage) => void
    mocks.list.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    const old = state.load()
    const oldSignal = mocks.list.mock.calls.at(-1)![2] as AbortSignal
    props.circleId = 8
    state.period.value = 'undated'
    mocks.list.mockResolvedValueOnce(page(['new-circle']))
    await flush()
    expect(oldSignal.aborted).toBe(true)
    finish(page(['stale']))
    await old
    expect(state.photos.value.map((photo) => photo.id)).toEqual(['new-circle'])
    expect(mocks.list).toHaveBeenLastCalledWith(8, undefined, expect.any(AbortSignal), {
      month: 'undated',
      search: undefined,
    })
  })

  it('退圈或无权时清除旧照片，不能保留可重试的旧页', async () => {
    mocks.list.mockResolvedValueOnce(page(['private'], 'edge'))
    const { state } = setup()
    await flush()
    mocks.list.mockRejectedValueOnce({
      isAxiosError: true,
      response: { status: 404 },
      message: '没有权限',
    })
    await state.load(true)
    expect(state.photos.value).toEqual([])
    expect(state.cursor.value).toBeUndefined()
    expect(state.retryMore.value).toBe(false)
  })

  it('切筛选关闭当前相册大图，清除恢复全部，空月份给出提示', async () => {
    mocks.list.mockResolvedValueOnce(page(['shown']))
    const { state } = setup()
    await flush()
    space.photoViewer = { items: [{ id: 'shown' }] }
    state.period.value = 'undated'
    await flush()
    expect(space.photoViewer).toBeUndefined()
    state.clearFilters()
    await flush()
    expect(mocks.list).toHaveBeenLastCalledWith(7, undefined, expect.any(AbortSignal), {
      month: undefined,
      search: undefined,
    })
    const count = mocks.list.mock.calls.length
    state.period.value = 'month'
    state.month.value = ''
    await flush()
    expect(mocks.list).toHaveBeenCalledTimes(count)
    expect(state.error.value).toContain('请选择事情发生的月份')
  })
})
