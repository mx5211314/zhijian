import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRenderer, h, nextTick, reactive, ssrContextKey, type Ref } from 'vue'
import { readFileSync } from 'node:fs'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import * as Vue from 'vue'
import FeedView from './FeedView.vue'
import type { Post } from '../types'

const mocks = vi.hoisted(() => ({
  feed: vi.fn(),
  route: { path: '/' },
  space: { search: '', refreshKey: 0, openComposer: vi.fn() },
}))
vi.mock('vue-router', () => ({ useRoute: () => mocks.route }))
vi.mock('../stores/auth', () => ({ useAuthStore: () => ({ user: null }) }))
vi.mock('../stores/space', () => ({ useSpaceStore: () => mocks.space }))
vi.mock('../lib/api', () => ({
  api: { feed: mocks.feed },
  errorMessage: (cause: unknown) => (cause instanceof Error ? cause.message : String(cause)),
}))
vi.mock('/images/mountain.jpg', () => ({ default: '/images/mountain.jpg' }))
vi.mock('../components/PostCard.vue', () => ({ default: {} }))
vi.mock('../components/Avatar.vue', () => ({ default: {} }))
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
  emptyTitle: Ref<string>
  emptyText: Ref<string>
  load: (more?: boolean) => Promise<void>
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
const { descriptor } = parse(source)
const script = compileScript(descriptor, { id: 'feed-test' })
const template = compileTemplate({
  source: descriptor.template!.content,
  filename: 'FeedView.vue',
  id: 'feed-test',
  compilerOptions: { bindingMetadata: script.bindings },
})
// node 环境默认生成 SSR 模板；本地编译客户端模板供内存渲染器检查，不使用浏览器。
const renderTemplate = new Function(
  'Vue',
  template.code
    .replace(
      /import \{([\s\S]*?)\} from ["']vue["']/g,
      (_match, imports: string) => `const {${imports.replace(/\bas\b/g, ':')}} = Vue`,
    )
    .replace('export function render', 'return function render'),
)(Vue) as (...args: unknown[]) => Vue.VNode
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
  mocks.route = reactive({ path: '/' })
  mocks.space = reactive({ search: '', refreshKey: 0, openComposer: vi.fn() })
  mocks.feed.mockResolvedValue({ items: [], nextCursor: undefined })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  unmounts.splice(0).forEach((unmount) => unmount())
  vi.restoreAllMocks()
})

describe('动态列表回归', () => {
  it.each(['route', 'search', 'tab'] as const)(
    '%s 切换立即清空列表与游标，旧分页响应不能回填',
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
      expect(state.posts.value).toEqual([])
      expect(state.cursor.value).toBeUndefined()
      expect(state.loading.value).toBe(true)
      expect(mocks.feed).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: undefined }))
      old.resolve({ items: [post(2)], nextCursor: 3 })
      await oldLoad
      expect(state.posts.value).toEqual([])
      expect(state.loading.value).toBe(true)
      fresh.reject(new Error('新筛选失败'))
      await settle()
      expect(state.posts.value).toEqual([])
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
    expect(mocks.feed).toHaveBeenLastCalledWith({
      kind: 'MEMORY',
      scope: undefined,
      search: undefined,
      cursor: undefined,
      photosOnly: false,
    })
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
    expect(mocks.feed).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: undefined }))
    expect(state.posts.value).toEqual([post(3)])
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
    expect(mocks.feed).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 7 }))
    expect(state.posts.value.map((item) => item.id)).toEqual([1, 2, 3])
    expect(state.error.value).toBe('')
  })

  it('搜索空态优先于收藏分类，清除搜索而非发布', async () => {
    mocks.route.path = '/saved'
    mocks.space.search = '很长的搜索词'.repeat(50)
    const { root } = setup(true)
    await settle()
    expect(text(root)).toContain('没有找到匹配的记录')
    expect(text(root)).not.toContain('写下第一件')
    const search = descendants(root).find(
      (el) => el.tag === 'span' && text(el).startsWith('搜索“'),
    )!
    expect(search.props.class).toContain('min-w-0')
    expect(search.props.class).toContain('[overflow-wrap:anywhere]')
    expect(button(root, '清除筛选').props.class).toContain('shrink-0')
    click(button(root, '清除搜索'))
    await settle()
    expect(mocks.space.search).toBe('')
    expect(text(root)).toContain('还没有收藏的小事')
    expect(mocks.space.openComposer).not.toHaveBeenCalled()
  })

  it.each([
    ['photos', '还没有照片记录', '分享第一张照片', 'NOTE'],
    ['memories', '还没有共同记录', '发起共同记录', 'MEMORY'],
  ])('%s 分类空态与发布类型准确，并标记选中按钮', async (tab, title, action, kind) => {
    const { root } = setup(true)
    await settle()
    const label = tab === 'photos' ? '照片' : '共同记录'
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

  it('共同记录路由空态发布 MEMORY，收藏空态无发布按钮', async () => {
    mocks.route.path = '/memories'
    const { root } = setup(true)
    await settle()
    expect(text(root)).toContain('还没有共同记录')
    click(button(root, '发起共同记录'))
    expect(mocks.space.openComposer).toHaveBeenCalledWith('MEMORY')
    mocks.route.path = '/saved'
    await settle()
    expect(text(root)).toContain('还没有收藏的小事')
    expect(button(root, '写下第一件')).toBeUndefined()
    expect(button(root, '发起共同记录')).toBeUndefined()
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
    expect(mocks.feed).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: undefined }))
  })
})
