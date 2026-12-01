import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { useSaveState } from './use-save-state'
import { registerUnsavedEditor, allowEditorNavigation } from '../lib/unsaved-changes'
import { useConfirmationStore } from '../stores/confirmation'

describe('统一保存状态', () => {
  let scope: ReturnType<typeof effectScope>
  let online: boolean
  beforeEach(() => {
    setActivePinia(createPinia())
    online = true
    vi.stubGlobal('navigator', { get onLine() { return online } })
    vi.stubGlobal('window', new EventTarget())
    scope = effectScope()
  })
  afterEach(() => { scope.stop(); vi.unstubAllGlobals() })

  it('保存成功后，之后的新编辑仍被识别为未保存', () => {
    const content = ref('初始')
    const state = scope.run(() => useSaveState({ snapshot: () => content.value, retry: vi.fn() }))!
    content.value = '提交内容'
    expect(state.start()).toBe(true)
    expect(state.start()).toBe(false)
    state.succeed()
    expect(state.label()).toBe('已保存')
    expect(state.dirty.value).toBe(false)
    content.value = '之后的修改'
    expect(state.dirty.value).toBe(true)
    expect(state.label('保存修改')).toBe('保存修改')
  })

  it('采用实际保存快照后仍识别后续新增修改', () => {
    const content = ref('上传前')
    const state = scope.run(() => useSaveState({ snapshot: () => content.value, retry: vi.fn() }))!
    expect(state.start()).toBe(true)
    content.value = '上传期间追加'
    state.succeed(content.value)
    expect(state.dirty.value).toBe(false)
    expect(state.status.value).toBe('saved')
    content.value = '保存之后继续写'
    expect(state.dirty.value).toBe(true)
    expect(state.status.value).toBe('idle')
  })

  it('离线保存失败后只在恢复网络时提示，不自动提交', async () => {
    const content = ref('本机修改'), retry = vi.fn()
    const state = scope.run(() => useSaveState({ snapshot: () => content.value, retry }))!
    online = false
    window.dispatchEvent(new Event('offline'))
    expect(state.start()).toBe(true)
    state.fail(new Error('断网'))
    expect(state.label()).toBe('保存失败')
    expect(state.retryAvailable.value).toBe(false)
    online = true
    window.dispatchEvent(new Event('online'))
    await nextTick()
    expect(state.retryAvailable.value).toBe(true)
    expect(retry).not.toHaveBeenCalled()
    await state.retry()
    expect(retry).toHaveBeenCalledOnce()
  })

  it('取消关闭确认保留表单；确认期间内容变更则不关闭', async () => {
    const content = ref('原始内容')
    const pinia = createPinia()
    setActivePinia(pinia)
    const state = scope.run(() => useSaveState({ snapshot: () => content.value, retry: vi.fn() }))!
    content.value = '尚未保存'
    const confirmClose = state.confirmClose()
    await nextTick()
    content.value = '更新后的修改'
    useConfirmationStore(pinia).answer(true)
    expect(await confirmClose).toBe(false)
    expect(state.dirty.value).toBe(true)
  })

  it('导航确认期间如果再次编辑，不离开页面', async () => {
    const dirty = ref(true), value = ref('A'), busy = ref(false)
    const unregister = registerUnsavedEditor({ active: () => true, dirty: () => dirty.value,
      busy: () => busy.value, snapshot: () => value.value })
    const ask = vi.fn(async () => { value.value = 'B'; return true })
    try { expect(await allowEditorNavigation(ask)).toBe(false) } finally { unregister() }
    expect(ask).toHaveBeenCalledOnce()
  })
})
