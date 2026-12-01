import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRenderer, h, nextTick, ref } from 'vue'
import { useBrowsingMemory } from './use-browsing-memory'
import { readBrowsingEntry, writeBrowsingEntry } from '../lib/browsing-memory'
let owner = { id: 7, grant: 'test' }
vi.mock('../lib/local-drafts', () => ({ writingOwner: () => owner, LOCAL_LOGOUT_EVENT: 'between:local-logout' }))
vi.mock('../lib/list-loading', () => ({ afterListPaint: () => Promise.resolve() }))
const values = new Map<string, string>(), unmounts: (() => void)[] = []
let browser: EventTarget & { scrollY: number; scrollTo: ReturnType<typeof vi.fn> }
const renderer = createRenderer<object, object>({ patchProp: () => {}, insert: () => {}, remove: () => {}, createElement: () => ({}), createText: () => ({}), createComment: () => ({}), setText: () => {}, setElementText: () => {}, parentNode: () => null, nextSibling: () => null })
async function flush() { for (let index = 0; index < 8; index++) { await Promise.resolve(); await nextTick() } }
beforeEach(() => {
  owner = { id: 7, grant: 'test' }
  values.clear()
  browser = Object.assign(new EventTarget(), { scrollY: 0, scrollTo: vi.fn(), requestAnimationFrame: (fn: FrameRequestCallback) => setTimeout(fn, 0), cancelAnimationFrame: clearTimeout })
  vi.stubGlobal('window', browser)
  vi.stubGlobal('document', { body: { style: {} }, querySelectorAll: () => [] })
  vi.stubGlobal('sessionStorage', { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value), removeItem: (key: string) => values.delete(key) })
})
afterEach(() => { unmounts.splice(0).forEach(fn => fn()); vi.unstubAllGlobals() })
function mount(more?: () => Promise<void>) {
  const key = ref('feed:/'), filter = ref(''), count = ref(0), loading = ref(true), hasMore = ref(true), error = ref('')
  const loadMore = vi.fn(more ?? (async () => { count.value += 12 }))
  const app = renderer.createApp({ setup() {
    useBrowsingMemory({ key: () => key.value, state: () => ({ search: filter.value }), apply: state => { filter.value = String(state.search ?? '') }, count: () => count.value, hasMore: () => hasMore.value, loading: () => loading.value, error: () => error.value, loadMore })
    return () => h('div')
  } })
  app.mount({}); unmounts.push(() => app.unmount())
  return { key, filter, count, loading, hasMore, error, loadMore }
}
describe('浏览恢复调度', () => {
  it('先恢复筛选，再通过原接口补足多页，最后恢复位置', async () => {
    writeBrowsingEntry('feed:/', { state: { search: '海边' }, count: 36, position: { top: 2200 } })
    const state = mount(); expect(state.filter.value).toBe('海边')
    state.count.value = 12; state.loading.value = false; await flush()
    expect(state.loadMore).toHaveBeenCalledTimes(2)
    expect(browser.scrollTo).toHaveBeenLastCalledWith({ top: 2200, behavior: 'instant' })
  })
  it('恢复中切换条件，旧恢复不能再滚动新列表', async () => {
    writeBrowsingEntry('feed:/', { state: {}, count: 36, position: { top: 2200 } })
    let resolve!: () => void
    const state = mount(() => new Promise<void>(done => { resolve = done }))
    state.count.value = 12; state.loading.value = false; await flush()
    state.filter.value = '新条件'; state.hasMore.value = false; resolve(); await flush()
    expect(browser.scrollTo).not.toHaveBeenCalled()
    expect(readBrowsingEntry('feed:/')?.state.search).toBe('新条件')
  })
  it('恢复出错保留线索供重试，用户滚动或退出取消旧恢复', async () => {
    writeBrowsingEntry('feed:/', { state: {}, count: 36, position: { top: 2200 } })
    const state = mount(async () => { state.error.value = '断网' })
    state.count.value = 12; state.loading.value = false; await flush()
    expect(browser.scrollTo).not.toHaveBeenCalled()
    expect(readBrowsingEntry('feed:/')?.count).toBe(36)
    browser.dispatchEvent(new Event('wheel')); state.error.value = ''; await flush()
    expect(browser.scrollTo).not.toHaveBeenCalled()
    browser.dispatchEvent(new Event('between:local-logout')); state.count.value = 24; await flush()
    expect(values.size).toBe(0)
  })
  it('页面分别保存条件，返回时不把前一个页面状态写入新页面', async () => {
    const state = mount(); state.loading.value = false; state.count.value = 12; state.filter.value = '第一页'; await flush()
    state.key.value = 'feed:/memories'; state.filter.value = '第二页'; await flush()
    expect(readBrowsingEntry('feed:/')?.state.search).toBe('第一页')
    state.key.value = 'feed:/'; await flush()
    expect(state.filter.value).toBe('第一页')
    expect(readBrowsingEntry('feed:/memories')?.state.search).toBe('第二页')
  })
  it('详情锁定背景时等待关闭，详情内滚动不取消列表恢复', async () => {
    let changed!: MutationCallback
    const disconnect = vi.fn()
    vi.stubGlobal('MutationObserver', class { constructor(callback: MutationCallback) { changed = callback } observe() {} disconnect = disconnect })
    const body = document.body.style
    body.position = 'fixed'; body.top = '-1200px'
    writeBrowsingEntry('feed:/', { state: {}, count: 24, position: { top: 1200 } })
    const state = mount(); state.count.value = 12; state.loading.value = false; await flush()
    browser.dispatchEvent(new Event('wheel')); await flush()
    expect(state.loadMore).not.toHaveBeenCalled()
    expect(browser.scrollTo).not.toHaveBeenCalled()
    body.position = ''; changed([], {} as MutationObserver); await flush()
    expect(state.loadMore).toHaveBeenCalledTimes(1)
    expect(browser.scrollTo).toHaveBeenLastCalledWith({ top: 1200, behavior: 'instant' })
    unmounts.splice(0).forEach(fn => fn()); expect(disconnect).toHaveBeenCalledOnce()
  })
  it('账号授权变更后旧页面不把其筛选和位置写入新账号', async () => {
    const state = mount(); state.count.value = 12; state.loading.value = false; await flush()
    owner = { id: 8, grant: 'new' }
    state.filter.value = '旧账号查询'; await flush()
    unmounts.splice(0).forEach(fn => fn())
    expect(readBrowsingEntry('feed:/')).toBeUndefined()
  })
})
