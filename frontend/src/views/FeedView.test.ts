import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRenderer, h, nextTick, reactive, ssrContextKey, type Ref } from 'vue'
import { readFileSync } from 'node:fs'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import * as Vue from 'vue'
import FeedView from './FeedView.vue'
import ContentTabs from '../components/ContentTabs.vue'
import ListContinuation from '../components/ListContinuation.vue'
import type { ContentFilters, HomepagePreferences, Post } from '../types'

const mocks = vi.hoisted(() => ({
  feed: vi.fn(),
  route: { path: '/' },
  space: { search: '', refreshKey: 0, openComposer: vi.fn() },
  homepage: {
    preferences: {
      favoriteCircleIds: [],
      circleId: null,
      kind: 'ALL',
      density: 'COMPACT',
    } as HomepagePreferences,
    setFilter: vi.fn(),
  },
  rememberSearch: vi.fn(),
  browsingState: {} as Record<string, unknown>,
  accessibility: { preferences: { largeText: false, simpleHome: false, highContrast: false } },
}))
vi.mock('vue-router', () => ({ useRoute: () => mocks.route }))
vi.mock('../stores/auth', () => ({ useAuthStore: () => ({ user: null }) }))
vi.mock('../stores/space', () => ({ useSpaceStore: () => mocks.space }))
vi.mock('../stores/homepage', () => ({ useHomepageStore: () => mocks.homepage }))
vi.mock('../stores/accessibility', () => ({ useAccessibilityStore: () => mocks.accessibility }))
vi.mock('../composables/use-browsing-memory', async () => {
  const { watch } = await import('vue')
  return {
    useBrowsingMemory: (options: {
      key: () => string
      apply: (state: Record<string, unknown>) => void
    }) => {
      watch(options.key, () => options.apply(mocks.browsingState), {
        immediate: true,
        flush: 'sync',
      })
    },
  }
})
vi.mock('../stores/recent-search', () => ({
  useRecentSearchStore: () => ({
    remember: mocks.rememberSearch,
    load: vi.fn(),
    keywords: [],
    error: '',
    busy: false,
  }),
}))
vi.mock('../lib/api', () => ({
  api: { feed: mocks.feed },
  errorMessage: (cause: unknown) => (cause instanceof Error ? cause.message : String(cause)),
}))
vi.mock('/images/mountain.jpg', () => ({ default: '/images/mountain.jpg' }))
vi.mock('../components/PostCard.vue', () => ({ default: {} }))
vi.mock('../components/HomeWelcome.vue', () => ({ default: {} }))
vi.mock('../components/HomeSide.vue', () => ({ default: {} }))
vi.mock('../components/Avatar.vue', () => ({ default: {} }))
vi.mock('../components/BookmarkFolders.vue', () => ({ default: {} }))
vi.mock('../components/BookmarkMover.vue', () => ({ default: {} }))
vi.mock('../components/HomepagePersonalization.vue', () => ({ default: {} }))
vi.mock('../components/PullToRefresh.vue', async () => {
  const { h } = await import('vue')
  return {
    default: {
      setup:
        (_: unknown, { slots }: { slots: { default?: () => Vue.VNode[] } }) =>
        () =>
          h('div', slots.default?.() ?? []),
    },
  }
})
vi.mock('../components/EmptyState.vue', async () => {
  const { h } = await import('vue')
  return {
    default: {
      props: ['title', 'text'],
      setup:
        (
          props: { title: string; text: string },
          context: { slots: { default?: () => Vue.VNodeChild } },
        ) =>
        () =>
          h('section', [h('h2', props.title), h('p', props.text), context.slots.default?.()]),
    },
  }
})

type State = {
  posts: Ref<Post[]>
  cursor: Ref<number | undefined>
  error: Ref<string>
  loading: Ref<boolean>
  retryMore: Ref<boolean>
  tab: Ref<string>
  filters: Ref<ContentFilters>
  folder: Ref<string>
  savedSort: Ref<string>
  recordSort: Ref<'newest' | 'occurred' | 'recentInteraction' | 'photosFirst'>
  sortCursor: Ref<string | undefined>
  emptyTitle: Ref<string>
  emptyText: Ref<string>
  load: (more?: boolean) => Promise<void>
  update: (post: Post) => void
  deleted: (id: number) => void
  homepageFilters: Ref<ContentFilters>
  setSearchFilters: (value: ContentFilters) => void
  clearParticipation: () => void
}
type Node = {
  tag: string
  text: string
  props: Record<string, unknown>
  children: Node[]
  parent: Node | null
}
const node = (tag = '', text = ''): Node => ({ tag, text, props: {}, children: [], parent: null })
const renderer = createRenderer<Node, Node>({
  patchProp: (el, key, _old, value) => {
    el.props[key] = value
  },
  insert: (el, parent, anchor) => {
    if (el.parent) el.parent.children.splice(el.parent.children.indexOf(el), 1)
    const index = anchor ? parent.children.indexOf(anchor) : -1
    parent.children.splice(index < 0 ? parent.children.length : index, 0, el)
    el.parent = parent
  },
  remove: (el) => {
    if (el.parent) el.parent.children.splice(el.parent.children.indexOf(el), 1)
    el.parent = null
  },
  createElement: (tag) => node(tag),
  createText: (text) => node('', text),
  createComment: () => node(),
  setText: (el, text) => {
    el.text = text
  },
  setElementText: (el, text) => {
    el.text = text
    el.children = []
  },
  parentNode: (el) => el.parent,
  nextSibling: (el) => el.parent?.children[el.parent.children.indexOf(el) + 1] ?? null,
})
const source = readFileSync(new URL('./FeedView.vue', import.meta.url), 'utf8')
// node 环境默认生成 SSR 模板；本地编译客户端模板供内存渲染器检查，不使用浏览器。
function clientTemplate(source: string, filename: string) {
  const { descriptor } = parse(source)
  const script = compileScript(descriptor, { id: filename })
  const template = compileTemplate({
    source: descriptor.template!.content,
    filename,
    id: filename,
    compilerOptions: { bindingMetadata: script.bindings },
  })
  return new Function(
    'Vue',
    template.code
      .replace(
        /import \{([\s\S]*?)\} from ["']vue["']/g,
        (_match, imports: string) => `const {${imports.replace(/\bas\b/g, ':')}} = Vue`,
      )
      .replace('export function render', 'return function render'),
  )(Vue) as (...args: unknown[]) => Vue.VNode
}
const renderTemplate = clientTemplate(source, 'FeedView.vue')
// 使用真实分类组件，继续覆盖子组件事件到筛选接口的整条链路。
ContentTabs.render = clientTemplate(
  readFileSync(new URL('../components/ContentTabs.vue', import.meta.url), 'utf8'),
  'ContentTabs.vue',
)
ListContinuation.render = clientTemplate(
  readFileSync(new URL('../components/ListContinuation.vue', import.meta.url), 'utf8'),
  'ListContinuation.vue',
)
const unmounts: (() => void)[] = []
function setup(render = false) {
  let state!: State
  // 沿用个人资料测试的内存渲染器，不创建 DOM 或启动浏览器。
  const app = renderer.createApp({
    setup() {
      const bindings = FeedView.setup!({}, { expose: () => {} } as never)
      state = bindings as unknown as State
      const setupState = Vue.proxyRefs(bindings as Record<string, unknown>)
      return () => (render ? renderTemplate({}, [], {}, setupState) : h('div'))
    },
  })
  app.provide(ssrContextKey, { modules: new Set() })
  const root = node('root')
  app.mount(root)
  unmounts.push(() => app.unmount())
  return { state, root }
}
function deferred() {
  let resolve!: (value: { items: Post[]; nextCursor?: number }) => void
  let reject!: (reason: Error) => void
  const promise = new Promise<{ items: Post[]; nextCursor?: number }>((done, fail) => {
    resolve = done
    reject = fail
  })
  return { promise, resolve, reject }
}
const post = (id: number, images: Post['images'] = []) => ({ id, images }) as Post
async function settle() {
  await Promise.resolve()
  await nextTick()
}
function descendants(root: Node): Node[] {
  return root.children.flatMap((child) => [child, ...descendants(child)])
}
function text(root: Node): string {
  return root.text + root.children.map(text).join('')
}
function button(root: Node, label: string) {
  return descendants(root).find((el) => el.tag === 'button' && text(el).includes(label))!
}
function click(el: Node) {
  ;(el.props.onClick as () => void)()
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.browsingState = {}
  mocks.route = reactive({ path: '/' })
  mocks.space = reactive({ search: '', refreshKey: 0, openComposer: vi.fn() })
  mocks.homepage = reactive({
    preferences: {
      favoriteCircleIds: [],
      circleId: null,
      kind: 'ALL',
      density: 'COMPACT',
    } as HomepagePreferences,
    setFilter: vi.fn(),
  })
  mocks.homepage.setFilter.mockImplementation((value: Partial<HomepagePreferences>) => {
    Object.assign(mocks.homepage.preferences, value)
  })
  mocks.feed.mockResolvedValue({ items: [], nextCursor: undefined })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  unmounts.splice(0).forEach((unmount) => unmount())
  vi.restoreAllMocks()
})

describe('动态列表回归', () => {
  it('只有排序游标时继续显示翻页入口，不提前宣告已翻完', async () => {
    mocks.feed.mockResolvedValueOnce({ items: [post(1)], nextSortCursor: 'remaining-sorted-page' })
    const { root } = setup(true)
    await settle()
    expect(text(root)).not.toContain('暂时翻到这里')
    expect(text(root)).toContain('再往前翻翻')
  })

  it('空收藏夹说明当前范围，并能回到全部收藏', async () => {
    mocks.route.path = '/saved'
    const { state, root } = setup(true)
    await settle()
    state.folder.value = '5'
    await settle()
    expect(text(root)).toContain('这个收藏夹还是空的')
    expect(text(root)).not.toContain('还没有收藏的小事')
    click(button(root, '查看全部收藏'))
    await settle()
    expect(state.folder.value).toBe('all')
    expect(mocks.feed).toHaveBeenLastCalledWith(
      expect.objectContaining({ scope: 'saved', folderId: undefined }),
      expect.any(AbortSignal),
    )
  })

  it('参与条件和搜索一起为空时，清除入口应解除全部条件', async () => {
    const { state, root } = setup(true)
    await settle()
    state.setSearchFilters({ participated: true, authorId: 9 })
    mocks.space.search = '搜不到的词'
    await settle()
    expect(text(root)).toContain('没有找到匹配的记录')
    click(button(root, '清除搜索'))
    await settle()
    expect(mocks.space.search).toBe('')
    expect(mocks.feed).toHaveBeenLastCalledWith(
      expect.objectContaining({ sort: 'newest', search: undefined }),
      expect.any(AbortSignal),
    )
    expect(mocks.feed.mock.lastCall?.[0]).not.toHaveProperty('authorId')
  })

  it.each(['newest', 'occurred', 'recentInteraction', 'photosFirst'] as const)(
    '记录排序 %s 交由服务端执行并重置分页',
    async (sort) => {
      mocks.feed.mockResolvedValueOnce({
        items: [post(1)],
        nextCursor: 7,
        nextSortCursor: 'previous-page',
      })
      const { state } = setup()
      await settle()
      state.recordSort.value = sort
      await settle()
      expect(mocks.feed).toHaveBeenLastCalledWith(
        expect.objectContaining({ sort, cursor: undefined, sortCursor: undefined }),
        expect.any(AbortSignal),
      )
    },
  )
  it('复合游标原样传回，切换排序后取消旧请求并忽略晚到结果', async () => {
    mocks.feed.mockResolvedValueOnce({
      items: [post(9)],
      nextCursor: 9,
      nextSortCursor: 'stable-boundary',
    })
    const { state } = setup()
    await settle()
    const old = deferred()
    mocks.feed.mockReturnValueOnce(old.promise)
    const pending = state.load(true)
    expect(mocks.feed).toHaveBeenLastCalledWith(
      expect.objectContaining({ cursor: 9, sortCursor: 'stable-boundary' }),
      expect.any(AbortSignal),
    )
    const signal = mocks.feed.mock.calls.at(-1)![1] as AbortSignal
    mocks.feed.mockResolvedValueOnce({ items: [post(20)], nextCursor: undefined })
    state.recordSort.value = 'occurred'
    await settle()
    expect(signal.aborted).toBe(true)
    expect(state.sortCursor.value).toBeUndefined()
    old.resolve({ items: [post(2)], nextCursor: 2 })
    await pending
    expect(state.posts.value.map((item) => item.id)).toEqual([20])
  })
  it('照片优先不会退化成只看照片，参与为空时解释参与范围', async () => {
    const { state } = setup()
    await settle()
    mocks.feed.mockResolvedValueOnce({ items: [post(5), post(4)], nextCursor: undefined })
    state.recordSort.value = 'photosFirst'
    await settle()
    expect(mocks.feed).toHaveBeenLastCalledWith(
      expect.objectContaining({ sort: 'photosFirst', photosOnly: false }),
      expect.any(AbortSignal),
    )
    expect(state.posts.value).toHaveLength(2)
    state.setSearchFilters({ participated: true })
    await settle()
    expect(state.emptyTitle.value).toBe('还没有你参与过的共同回忆')
    expect(state.emptyText.value).toContain('发起或补充')
  })
  it('参与条件映射兼容接口，关闭时保留其他条件和普通排序', async () => {
    const { state } = setup()
    await settle()
    state.recordSort.value = 'occurred'
    state.setSearchFilters({
      circleId: 12,
      kind: 'MEMORY',
      authorId: 5,
      photosOnly: true,
      participated: true,
    })
    await settle()
    expect(mocks.feed).toHaveBeenLastCalledWith(
      expect.objectContaining({
        circleId: 12,
        kind: 'MEMORY',
        authorId: 5,
        photosOnly: true,
        sort: 'participated',
        cursor: undefined,
        sortCursor: undefined,
      }),
      expect.any(AbortSignal),
    )
    expect(mocks.feed.mock.lastCall?.[0]).not.toHaveProperty('participated')
    expect(state.recordSort.value).toBe('occurred')
    state.clearParticipation()
    await settle()
    expect(mocks.feed).toHaveBeenLastCalledWith(
      expect.objectContaining({
        circleId: 12,
        kind: 'MEMORY',
        authorId: 5,
        photosOnly: true,
        sort: 'occurred',
      }),
      expect.any(AbortSignal),
    )
    expect(state.filters.value.participated).toBeUndefined()
  })
  it.each([
    { recordSort: 'participated', filters: {}, sort: 'newest' },
    { recordSort: 'photosFirst', filters: { participated: true }, sort: 'photosFirst' },
  ])('参与筛选恢复并迁移旧浏览状态 $recordSort', async ({ recordSort, filters, sort }) => {
    mocks.browsingState = { recordSort, filters }
    const { state } = setup()
    await settle()
    expect(state.filters.value.participated).toBe(true)
    expect(state.recordSort.value).toBe(sort)
    expect(mocks.feed).toHaveBeenLastCalledWith(
      expect.objectContaining({ sort: 'participated' }),
      expect.any(AbortSignal),
    )
    state.clearParticipation()
    await settle()
    expect(mocks.feed).toHaveBeenLastCalledWith(
      expect.objectContaining({ sort }),
      expect.any(AbortSignal),
    )
  })
  it('仅保存当前成功的搜索第一页，失败、空词、旧响应和分页不写历史', async () => {
    const { state } = setup()
    await settle()
    expect(mocks.rememberSearch).not.toHaveBeenCalled()
    const stale = deferred()
    mocks.feed.mockReturnValueOnce(stale.promise)
    mocks.space.search = '旧关键词'
    await settle()
    mocks.feed.mockResolvedValueOnce({ items: [post(1)], nextCursor: 7 })
    mocks.space.search = '新关键词'
    await settle()
    expect(mocks.rememberSearch).toHaveBeenCalledExactlyOnceWith('新关键词')
    stale.resolve({ items: [post(2)], nextCursor: 3 })
    await settle()
    expect(mocks.rememberSearch).toHaveBeenCalledTimes(1)
    mocks.feed.mockResolvedValueOnce({ items: [post(3)], nextCursor: undefined })
    await state.load(true)
    expect(mocks.rememberSearch).toHaveBeenCalledTimes(1)
    mocks.feed.mockRejectedValueOnce(new Error('搜索失败'))
    mocks.space.search = '失败词'
    await settle()
    expect(mocks.rememberSearch).toHaveBeenCalledTimes(1)
  })
  it('首页偏好参与查询并显示在筛选栏，阅读密度变化不重复请求', async () => {
    mocks.homepage.preferences = {
      favoriteCircleIds: [9],
      circleId: 9,
      kind: 'NOTE',
      density: 'LARGE',
    }
    const { state, root } = setup(true)
    await settle()
    expect(mocks.feed).toHaveBeenLastCalledWith(
      expect.objectContaining({ circleId: 9, kind: 'NOTE', photosOnly: false }),
      expect.any(AbortSignal),
    )
    expect(state.homepageFilters.value).toMatchObject({ circleId: 9, kind: 'NOTE' })
    const region = descendants(root).find((el) => el.props['aria-label'] === '记录列表')!
    expect(region.props.class).toContain('homepage-large')
    const calls = mocks.feed.mock.calls.length
    mocks.homepage.preferences.density = 'COMPACT'
    await settle()
    expect(mocks.feed).toHaveBeenCalledTimes(calls)
    expect(region.props.class).not.toContain('homepage-large')
  })
  it('手动圈子和类型立即更新默认偏好，清除后不会回到旧范围', async () => {
    mocks.homepage.preferences.circleId = 9
    mocks.homepage.preferences.kind = 'MEMORY'
    const { state } = setup()
    await settle()
    state.setSearchFilters({ circleId: 12, kind: 'NOTE', authorId: 5 })
    await settle()
    expect(mocks.homepage.setFilter).toHaveBeenLastCalledWith({ circleId: 12, kind: 'NOTE' })
    expect(mocks.feed).toHaveBeenLastCalledWith(
      expect.objectContaining({ circleId: 12, kind: 'NOTE', authorId: 5 }),
      expect.any(AbortSignal),
    )
    state.setSearchFilters({})
    await settle()
    expect(mocks.feed).toHaveBeenLastCalledWith(
      expect.objectContaining({ circleId: undefined, kind: undefined, photosOnly: false }),
      expect.any(AbortSignal),
    )
    expect(mocks.homepage.preferences.circleId).toBeNull()
  })
  it('照片与共同记录页签优先于首页默认内容，收藏和共同记录路由不套用首页范围', async () => {
    mocks.homepage.preferences = {
      favoriteCircleIds: [],
      circleId: 9,
      kind: 'NOTE',
      density: 'LARGE',
    }
    const { state } = setup()
    await settle()
    state.tab.value = 'photos'
    await settle()
    expect(mocks.feed).toHaveBeenLastCalledWith(
      expect.objectContaining({ circleId: 9, kind: undefined, photosOnly: true }),
      expect.any(AbortSignal),
    )
    mocks.homepage.preferences.kind = 'PHOTOS'
    state.tab.value = 'memories'
    await settle()
    expect(mocks.feed).toHaveBeenLastCalledWith(
      expect.objectContaining({ circleId: 9, kind: 'MEMORY', photosOnly: false }),
      expect.any(AbortSignal),
    )
    mocks.route.path = '/saved'
    await settle()
    expect(mocks.feed).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: undefined, photosOnly: false, scope: 'saved' }),
      expect.any(AbortSignal),
    )
    expect(mocks.feed.mock.lastCall?.[0].circleId).toBeUndefined()
    mocks.route.path = '/memories'
    await settle()
    expect(mocks.feed).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: 'MEMORY', photosOnly: false }),
      expect.any(AbortSignal),
    )
    expect(mocks.feed.mock.lastCall?.[0].circleId).toBeUndefined()
  })
  it('刷新中的旧响应不能恢复刚取消的收藏', async () => {
    mocks.route.path = '/saved'
    const savedPost = { ...post(1), bookmarked: true }
    mocks.feed.mockResolvedValueOnce({ items: [savedPost], nextCursor: 7 })
    const { state } = setup()
    await settle()
    const refresh = deferred()
    mocks.feed.mockReturnValueOnce(refresh.promise)
    const pending = state.load()
    state.update({ ...savedPost, bookmarked: false })
    expect(state.posts.value).toEqual([])
    refresh.resolve({ items: [savedPost], nextCursor: 5 })
    await pending
    expect(state.posts.value).toEqual([])
    expect(state.cursor.value).toBe(5)
    expect(state.loading.value).toBe(false)
  })
  it('分页中的旧响应不能覆盖收藏移动，仍保留其余记录和游标', async () => {
    mocks.route.path = '/saved'
    const savedPost = { ...post(1), bookmarked: true, bookmarkFolderId: 5 }
    mocks.feed.mockResolvedValue({ items: [savedPost], nextCursor: 7 })
    const { state } = setup()
    state.folder.value = '5'
    await settle()
    const pagination = deferred()
    mocks.feed.mockReturnValueOnce(pagination.promise)
    const pending = state.load(true)
    state.update({ ...savedPost, bookmarkFolderId: 6 })
    pagination.resolve({
      items: [savedPost, { ...post(2), bookmarked: true, bookmarkFolderId: 5 }],
      nextCursor: 3,
    })
    await pending
    expect(state.posts.value.map((item) => item.id)).toEqual([2])
    expect(state.cursor.value).toBe(3)
  })
  it('全部收藏刷新保留刚移动的归属，删除的记录也不会被旧快照恢复', async () => {
    mocks.route.path = '/saved'
    const savedPost = { ...post(1), bookmarked: true, bookmarkFolderId: 5 }
    mocks.feed.mockResolvedValueOnce({ items: [savedPost, post(2)], nextCursor: undefined })
    const { state } = setup()
    await settle()
    const refresh = deferred()
    mocks.feed.mockReturnValueOnce(refresh.promise)
    const pending = state.load()
    state.update({ ...savedPost, bookmarkFolderId: 6 })
    state.deleted(2)
    refresh.resolve({ items: [savedPost, post(2)], nextCursor: undefined })
    await pending
    expect(state.posts.value).toEqual([{ ...savedPost, bookmarkFolderId: 6 }])
  })
  it('组合条件变化会丢弃旧分页，照片补充匹配结果不会被客户端再过滤', async () => {
    mocks.feed.mockResolvedValueOnce({ items: [post(1)], nextCursor: 7 })
    const { state } = setup()
    await settle()
    const old = deferred()
    mocks.feed.mockReturnValueOnce(old.promise)
    const pending = state.load(true)
    mocks.feed.mockResolvedValueOnce({ items: [post(8)], nextCursor: undefined })
    state.filters.value = {
      circleId: 2,
      authorId: 3,
      fromDate: '2026-11-01',
      toDate: '2026-11-26',
      photosOnly: true,
    }
    expect(state.posts.value).toEqual([post(1)])
    expect(state.cursor.value).toBeUndefined()
    await settle()
    expect(mocks.feed).toHaveBeenLastCalledWith(
      expect.objectContaining({
        circleId: 2,
        authorId: 3,
        fromDate: '2026-11-01',
        toDate: '2026-11-26',
        photosOnly: true,
        cursor: undefined,
      }),
      expect.any(AbortSignal),
    )
    old.resolve({ items: [post(2)], nextCursor: 4 })
    await pending
    expect(state.posts.value.map((item) => item.id)).toEqual([8])
  })
  it('收藏夹与排序一起传给服务端，改变后从第一页加载', async () => {
    mocks.route.path = '/saved'
    const { state } = setup()
    await settle()
    expect(mocks.feed).toHaveBeenLastCalledWith(
      expect.objectContaining({ scope: 'saved', sort: 'savedNewest' }),
      expect.any(AbortSignal),
    )
    state.folder.value = '5'
    state.savedSort.value = 'oldest'
    await settle()
    expect(mocks.feed).toHaveBeenLastCalledWith(
      expect.objectContaining({ folderId: 5, sort: 'oldest', cursor: undefined }),
      expect.any(AbortSignal),
    )
  })
  it('反向日期范围保留已授权结果并提示，避免发出无效读取', async () => {
    mocks.feed.mockResolvedValueOnce({ items: [post(1)], nextCursor: 7 })
    const { state } = setup()
    await settle()
    mocks.feed.mockClear()
    state.filters.value = { fromDate: '2026-11-26', toDate: '2026-11-25' }
    await settle()
    expect(state.posts.value).toEqual([post(1)])
    expect(state.error.value).toContain('开始日期不能晚于结束日期')
    expect(mocks.feed).not.toHaveBeenCalled()
  })
  it.each(['route', 'search', 'tab'] as const)(
    '%s 切换保留已授权内容并重置游标，旧分页响应不能回填',
    async (filter) => {
      mocks.feed.mockResolvedValueOnce({ items: [post(1)], nextCursor: 7 })
      const { state } = setup()
      await settle()
      const old = deferred()
      mocks.feed.mockReturnValueOnce(old.promise)
      const oldLoad = state.load(true)
      const fresh = deferred()
      mocks.feed.mockReturnValueOnce(fresh.promise)
      if (filter === 'route') mocks.route.path = '/saved'
      if (filter === 'search') mocks.space.search = '新的搜索'
      if (filter === 'tab') state.tab.value = 'photos'
      expect(state.posts.value).toEqual([post(1)])
      expect(state.cursor.value).toBeUndefined()
      expect(state.loading.value).toBe(true)
      expect(mocks.feed).toHaveBeenLastCalledWith(
        expect.objectContaining({ cursor: undefined }),
        expect.any(AbortSignal),
      )
      old.resolve({ items: [post(2)], nextCursor: 3 })
      await oldLoad
      expect(state.posts.value).toEqual([post(1)])
      expect(state.loading.value).toBe(true)
      fresh.reject(new Error('新筛选失败'))
      await settle()
      expect(state.posts.value).toEqual([post(1)])
      expect(state.error.value).toBe('新筛选失败')
    },
  )

  it('切换路由重置照片分类，旧失败不能覆盖新结果', async () => {
    const { state } = setup()
    await settle()
    state.tab.value = 'photos'
    await settle()
    const old = deferred()
    mocks.feed.mockReturnValueOnce(old.promise)
    const oldLoad = state.load()
    mocks.feed.mockResolvedValue({ items: [post(9)], nextCursor: 8 })
    mocks.route.path = '/memories'
    await settle()
    old.reject(new Error('旧筛选失败'))
    await oldLoad
    expect(state.tab.value).toBe('all')
    expect(mocks.feed).toHaveBeenLastCalledWith(
      expect.objectContaining({
        kind: 'MEMORY',
        scope: undefined,
        search: undefined,
        cursor: undefined,
        photosOnly: false,
      }),
      expect.any(AbortSignal),
    )
    expect(state.posts.value).toEqual([post(9)])
    expect(state.error.value).toBe('')
  })

  it('同筛选刷新失败保留列表与游标，重试仍刷新第一页', async () => {
    mocks.feed.mockResolvedValueOnce({ items: [post(1)], nextCursor: 7 })
    const { state } = setup()
    await settle()
    const refresh = deferred()
    mocks.feed.mockReturnValueOnce(refresh.promise)
    mocks.space.refreshKey++
    expect(state.posts.value).toEqual([post(1)])
    expect(state.cursor.value).toBe(7)
    refresh.reject(new Error('刷新失败'))
    await settle()
    expect(state.posts.value).toEqual([post(1)])
    expect(state.cursor.value).toBe(7)
    expect(state.retryMore.value).toBe(false)
    mocks.feed.mockResolvedValueOnce({ items: [post(3)], nextCursor: 4 })
    await state.load(state.retryMore.value)
    expect(mocks.feed).toHaveBeenLastCalledWith(
      expect.objectContaining({ cursor: undefined }),
      expect.any(AbortSignal),
    )
    expect(state.posts.value).toEqual([post(3)])
  })

  it('仅有排序复合游标也能续页并按 id 去重', async () => {
    mocks.feed.mockResolvedValueOnce({ items: [post(1)], nextSortCursor: 'sorted-page-2' })
    const { state } = setup()
    await settle()
    expect(state.cursor.value).toBeUndefined()
    mocks.feed.mockResolvedValueOnce({ items: [post(1), post(2)] })
    await state.load(true)
    expect(mocks.feed).toHaveBeenLastCalledWith(
      expect.objectContaining({ sortCursor: 'sorted-page-2' }),
      expect.any(AbortSignal),
    )
    expect(state.posts.value.map((item) => item.id)).toEqual([1, 2])
  })

  it('分页反复失败始终重试同一游标，合并结果按 id 去重', async () => {
    mocks.feed.mockResolvedValueOnce({ items: [post(1), post(1), post(2)], nextCursor: 7 })
    const { state } = setup()
    await settle()
    expect(state.posts.value.map((item) => item.id)).toEqual([1, 2])
    for (let attempt = 0; attempt < 2; attempt++) {
      mocks.feed.mockRejectedValueOnce(new Error('分页失败'))
      await state.load(attempt ? state.retryMore.value : true)
      expect(state.retryMore.value).toBe(true)
      expect(state.cursor.value).toBe(7)
      expect(state.posts.value.map((item) => item.id)).toEqual([1, 2])
    }
    mocks.feed.mockResolvedValueOnce({ items: [post(2), post(3), post(3)], nextCursor: undefined })
    await state.load(state.retryMore.value)
    expect(mocks.feed).toHaveBeenLastCalledWith(
      expect.objectContaining({ cursor: 7 }),
      expect.any(AbortSignal),
    )
    expect(state.posts.value.map((item) => item.id)).toEqual([1, 2, 3])
    expect(state.error.value).toBe('')
  })

  it('搜索空态优先于收藏分类，清除搜索而非发布', async () => {
    mocks.route.path = '/saved'
    const { root } = setup(true)
    mocks.space.search = '很长的搜索词'.repeat(50)
    await settle()
    expect(text(root)).toContain('没有找到匹配的记录')
    expect(text(root)).not.toContain('写下第一件')
    expect(text(root)).not.toContain('搜索“')
    click(button(root, '清除搜索'))
    await settle()
    expect(mocks.space.search).toBe('')
    expect(text(root)).toContain('还没有收藏的小事')
    expect(mocks.space.openComposer).not.toHaveBeenCalled()
  })

  it('收藏关键词不带入首次进入的共同回忆栏目', async () => {
    mocks.route.path = '/saved'
    setup()
    await settle()
    mocks.space.search = '月亮'
    await settle()
    expect(mocks.feed).toHaveBeenLastCalledWith(
      expect.objectContaining({ search: '月亮', scope: 'saved' }),
      expect.any(AbortSignal),
    )
    mocks.route.path = '/memories'
    await settle()
    expect(mocks.space.search).toBe('')
    expect(mocks.feed).toHaveBeenLastCalledWith(
      expect.objectContaining({ search: undefined, kind: 'MEMORY' }),
      expect.any(AbortSignal),
    )
  })

  it.each([
    ['photos', '还没有照片记录', '分享第一张照片', 'NOTE'],
    ['memories', '还没有共同回忆', '发起共同回忆', 'MEMORY'],
  ])('%s 分类空态与发布类型准确，并标记选中按钮', async (tab, title, action, kind) => {
    const { root } = setup(true)
    await settle()
    const label = tab === 'photos' ? '照片' : '共同回忆'
    click(
      descendants(root).find(
        (el) => el.tag === 'button' && 'aria-pressed' in el.props && text(el).includes(label),
      )!,
    )
    await settle()
    expect(text(root)).toContain(title)
    click(button(root, action!))
    expect(mocks.space.openComposer).toHaveBeenCalledWith(kind)
    const tabs = descendants(root).filter((el) => el.tag === 'button' && 'aria-pressed' in el.props)
    expect(tabs.map((el) => el.props['aria-pressed'])).toEqual(
      tab === 'photos' ? [false, false, true] : [false, true, false],
    )
  })

  it('共同回忆路由空态发布 MEMORY，收藏空态无发布按钮', async () => {
    mocks.route.path = '/memories'
    const { root } = setup(true)
    await settle()
    expect(text(root)).toContain('还没有共同回忆')
    click(button(root, '发起共同回忆'))
    expect(mocks.space.openComposer).toHaveBeenCalledWith('MEMORY')
    mocks.route.path = '/saved'
    await settle()
    expect(text(root)).toContain('还没有收藏的小事')
    expect(button(root, '写下第一件')).toBeUndefined()
    expect(button(root, '发起共同回忆')).toBeUndefined()
  })

  it('列表 aria-busy 跟随加载，末页提示在刷新和失败时隐藏', async () => {
    mocks.feed.mockResolvedValueOnce({ items: [post(1)], nextCursor: undefined })
    const { root } = setup(true)
    const region = () => descendants(root).find((el) => el.props['aria-label'] === '记录列表')!
    expect(region().props['aria-busy']).toBe(true)
    await settle()
    expect(region().props['aria-busy']).toBe(false)
    expect(text(root)).toContain('暂时翻到这里')
    const refresh = deferred()
    mocks.feed.mockReturnValueOnce(refresh.promise)
    mocks.space.refreshKey++
    await nextTick()
    expect(region().props['aria-busy']).toBe(true)
    expect(text(root)).not.toContain('暂时翻到这里')
    refresh.reject(new Error('刷新失败'))
    await settle()
    expect(region().props['aria-busy']).toBe(false)
    expect(text(root)).not.toContain('暂时翻到这里')
    click(button(root, '重试'))
    await settle()
    expect(mocks.feed).toHaveBeenLastCalledWith(
      expect.objectContaining({ cursor: undefined }),
      expect.any(AbortSignal),
    )
  })
})
