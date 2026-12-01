import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRenderer, h, nextTick, reactive, ref } from 'vue'
import type { PostDetail } from '../types'
import { readBrowsingEntry, writeBrowsingEntry } from '../lib/browsing-memory'
import { useStoryReadingMemory } from './use-story-reading-memory'

let owner = { id: 7, grant: 'test' }
vi.mock('../lib/local-drafts', () => ({ writingOwner: () => owner }))
vi.mock('../lib/list-loading', () => ({ afterListPaint: () => Promise.resolve() }))
const values = new Map<string, string>(), unmounts: (() => void)[] = []
const renderer = createRenderer<object, object>({ patchProp: () => {}, insert: () => {}, remove: () => {}, createElement: () => ({}), createText: () => ({}), createComment: () => ({}), setText: () => {}, setElementText: () => {}, parentNode: () => null, nextSibling: () => null })
async function flush() { for (let index = 0; index < 8; index++) { await Promise.resolve(); await nextTick() } }
beforeEach(() => {
  owner = { id: 7, grant: 'test' }; values.clear()
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('sessionStorage', { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value), removeItem: (key: string) => values.delete(key) })
})
afterEach(() => { unmounts.splice(0).forEach(fn => fn()); vi.unstubAllGlobals() })
function mount(explicit = false) {
  const space = reactive({ postId: 3 as number | undefined, postTarget: explicit ? { postId: 3, type: 'COMMENT' } : undefined as { postId: number; type: string } | undefined })
  const detail = ref<PostDetail>(), expandedThreads = ref(new Set<number>())
  const element = Object.assign(new EventTarget(), { scrollTop: 0 })
  const container = ref(element as unknown as HTMLElement)
  let memory!: ReturnType<typeof useStoryReadingMemory>
  const app = renderer.createApp({ setup() { memory = useStoryReadingMemory(space, detail, container, () => true, expandedThreads); return () => h('div') } })
  app.mount({}); unmounts.push(() => app.unmount())
  function loaded() { detail.value = { post: { id: 3 }, contributions: [{ id: 5 }], comments: [{ id: 20 }, { id: 22, threadRootId: 20 }] } as PostDetail }
  return { space, detail, expandedThreads, element, memory, loaded }
}
describe('故事阅读位置恢复', () => {
  it('重新鉴权加载后只展开仍存在的正文和讨论，再恢复阅读位置', async () => {
    writeBrowsingEntry('story:3', { state: { expandedTexts: ['story-post-text', 'story-contribution-5-text', 'story-comment-22-text', 'deleted-text'], expandedThreads: [20, 999] }, count: 0, position: { top: 2400 } })
    const state = mount()
    expect(state.element.scrollTop).toBe(0); expect(state.memory.expandedTexts.value.size).toBe(0)
    state.loaded(); await flush()
    expect([...state.memory.expandedTexts.value]).toEqual(['story-post-text', 'story-contribution-5-text', 'story-comment-22-text'])
    expect([...state.expandedThreads.value]).toEqual([20]); expect(state.element.scrollTop).toBe(2400)
    state.memory.rememberExpandedText('story-post-text', false); await flush()
    expect(readBrowsingEntry('story:3')?.state.expandedTexts).not.toContain('story-post-text')
    state.element.scrollTop = 1800; state.space.postId = undefined; await flush()
    expect(readBrowsingEntry('story:3')?.position.top).toBe(1800)
  })
  it('显式通知目标优先，旧阅读状态不能覆盖已定位的目标', async () => {
    writeBrowsingEntry('story:3', { state: { expandedTexts: ['story-post-text'], expandedThreads: [20] }, count: 0, position: { top: 2400 } })
    const state = mount(true); state.loaded(); state.element.scrollTop = 600; await flush()
    expect(state.element.scrollTop).toBe(600); expect(state.memory.expandedTexts.value.size).toBe(0)
    expect(state.expandedThreads.value.size).toBe(0)
  })
  it('离开故事或账号切换后迟到的恢复不滚动也不写入新账号', async () => {
    writeBrowsingEntry('story:3', { state: {}, count: 0, position: { top: 2400 } })
    const state = mount(); state.loaded(); await nextTick()
    owner = { id: 8, grant: 'new' }; state.element.scrollTop = 12; await flush()
    expect(state.element.scrollTop).toBe(12)
    state.element.dispatchEvent(new Event('scroll')); state.space.postId = undefined; await flush()
    expect(readBrowsingEntry('story:3')).toBeUndefined()
  })
})
