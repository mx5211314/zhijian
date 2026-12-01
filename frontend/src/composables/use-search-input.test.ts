import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRenderer, h, nextTick, ref } from 'vue'
import { SEARCH_DEBOUNCE_MS, useSearchInput } from './use-search-input'

const renderer = createRenderer<object, object>({
  patchProp() {}, insert() {}, remove() {}, createElement: () => ({}),
  createText: () => ({}), createComment: () => ({}), setText() {}, setElementText() {},
  parentNode: () => null, nextSibling: () => null,
})
const unmounts: (() => void)[] = []
function setup() {
  const keyword = ref(''), commit = vi.fn((value: string) => { keyword.value = value })
  let state!: ReturnType<typeof useSearchInput>
  const app = renderer.createApp({ setup() { state = useSearchInput(() => keyword.value, commit); return () => h('div') } })
  app.mount({}); unmounts.push(() => app.unmount())
  const input = (value: string) => state.input({ target: { value } } as unknown as Event)
  return { state, keyword, commit, input, unmount: () => app.unmount() }
}
beforeEach(() => vi.useFakeTimers())
afterEach(() => { unmounts.splice(0).forEach(fn => fn()); vi.useRealTimers() })
describe('搜索输入防抖', () => {
  it('连续输入只在最后一次停顿 350ms 后提交一次', async () => {
    const { input, commit } = setup()
    input('海'); await vi.advanceTimersByTimeAsync(200)
    input('海风'); await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS - 1)
    expect(commit).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(commit).toHaveBeenCalledExactlyOnceWith('海风')
  })
  it('回车或选历史词立即执行且取消待执行计时', async () => {
    const { state, input, commit } = setup()
    input(' 海风 '); state.submit(); await vi.advanceTimersByTimeAsync(1000)
    expect(commit).toHaveBeenCalledExactlyOnceWith('海风')
    state.choose('山路'); expect(commit).toHaveBeenLastCalledWith('山路')
  })
  it('中文组词期间不搜索，结束后才开始防抖', async () => {
    const { state, input, commit } = setup()
    input('h'); state.compositionStart(); input('海')
    state.submit(); await vi.advanceTimersByTimeAsync(1000)
    expect(commit).not.toHaveBeenCalled()
    state.compositionEnd({ target: { value: '海风' } } as unknown as Event)
    await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS)
    expect(commit).toHaveBeenCalledExactlyOnceWith('海风')
  })
  it('清空立即提交，外部改变和卸载取消旧计时', async () => {
    const { state, input, keyword, commit, unmount } = setup()
    input('旧词'); input(''); await vi.advanceTimersByTimeAsync(1000)
    expect(commit).toHaveBeenCalledExactlyOnceWith('')
    input('不应执行'); keyword.value = '外部搜索'; await nextTick()
    await vi.advanceTimersByTimeAsync(1000)
    expect(state.text.value).toBe('外部搜索'); expect(commit).toHaveBeenCalledTimes(1)
    input('卸载后不执行'); unmount(); await vi.advanceTimersByTimeAsync(1000)
    expect(commit).toHaveBeenCalledTimes(1)
  })
})
