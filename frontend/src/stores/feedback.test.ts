import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { CanceledError } from 'axios'
import { useFeedbackStore } from './feedback'

beforeEach(() => setActivePinia(createPinia()))

describe('常驻错误及手动重试', () => {
  it('同样错误只显示一次，不同失败操作各保留恢复入口', () => {
    const store = useFeedbackStore(), retry = vi.fn()
    store.report('网络中断', retry, '重试保存', 'editor')
    const id = store.failures[0]!.id
    store.report('网络中断', retry, '重试保存', 'editor')
    store.report('网络中断', retry, '重试加载', 'list')
    expect(store.failures).toHaveLength(1)
    expect(store.failures[0]!.id).toBe(id)
    expect(store.failures[0]!.actions).toHaveLength(2)
    store.report('权限不足', retry, '重试保存', 'editor')
    expect(store.failures).toHaveLength(2)
    expect(store.failures[0]!.actions.map(item => item.label)).toEqual(['重试加载'])
  })
  it('错误不会超时消失，只有点击重试才执行操作', async () => {
    vi.useFakeTimers()
    try {
      const store = useFeedbackStore(), retry = vi.fn()
      store.report('网络中断', retry)
      await vi.advanceTimersByTimeAsync(10000)
      expect(store.failures).toHaveLength(1)
      expect(retry).not.toHaveBeenCalled()
      const item = store.failures[0]!
      await store.retry(item.id, item.actions[0]!.id)
      expect(retry).toHaveBeenCalledOnce()
      expect(store.failures).toHaveLength(0)
    } finally { vi.useRealTimers() }
  })
  it('重试防连点，成功只移除对应操作', async () => {
    const store = useFeedbackStore()
    let done!: () => void
    const retry = vi.fn(() => new Promise<void>(resolve => { done = resolve }))
    store.report('网络中断', retry, '重试保存', 'editor')
    store.report('网络中断', vi.fn(), '重试加载', 'list')
    const item = store.failures[0]!, action = item.actions[0]!
    const running = store.retry(item.id, action.id)
    await store.retry(item.id, action.id)
    expect(retry).toHaveBeenCalledOnce()
    expect(action.busy).toBe(true)
    done(); await running
    expect(store.failures[0]!.actions.map(item => item.label)).toEqual(['重试加载'])
  })
  it('抛错及业务层已捕获的再次失败都保留恢复入口', async () => {
    const store = useFeedbackStore()
    const retry = vi.fn().mockRejectedValue(new Error('网络中断'))
    store.report('网络中断', retry, '重试保存')
    const item = store.failures[0]!
    await store.retry(item.id, item.actions[0]!.id)
    expect(store.failures).toHaveLength(1)
    expect(store.failures[0]!.actions[0]!.busy).toBe(false)
    retry.mockImplementation(async () => { store.report('网络中断', retry, '重试保存') })
    await store.retry(item.id, item.actions[0]!.id)
    expect(store.failures).toHaveLength(1)
  })
  it('确认取消返回 false 时保留入口', async () => {
    const store = useFeedbackStore()
    store.report('临时失败', () => false)
    const item = store.failures[0]!
    await store.retry(item.id, item.actions[0]!.id)
    expect(store.failures).toHaveLength(1)
  })
  it('关闭弹窗、组件卸载、退出登录会清理回调，迟到失败不恢复', async () => {
    const store = useFeedbackStore()
    let reject!: (cause: Error) => void
    const retry = vi.fn(() => new Promise((_, fail) => { reject = fail }))
    store.report('临时失败', retry, '重试保存', 'editor', 'dialog:1')
    const item = store.failures[0]!, action = item.actions[0]!
    const running = store.retry(item.id, action.id)
    store.clearSurface('dialog:1')
    reject(new Error('网络中断')); await running
    expect(store.failures).toHaveLength(0)
    await store.retry(item.id, action.id)
    expect(retry).toHaveBeenCalledOnce()
    store.report('权限不足', retry, '重试', 'editor')
    store.clearOwner('editor')
    expect(store.failures).toHaveLength(0)
    store.report('临时失败', retry)
    store.reset()
    expect(store.failures).toHaveLength(0)
  })
  it('主动取消请求不弹出错误', () => {
    const store = useFeedbackStore()
    store.report(new CanceledError(), vi.fn())
    expect(store.failures).toHaveLength(0)
  })
  it('关闭弹窗和切换页面使已发起操作失效，新会话可重新报告', () => {
    const store = useFeedbackStore()
    const dialog = store.capture('dialog:1'), page = store.capture()
    store.clearSurface('dialog:1')
    expect(dialog()).toBe(false)
    expect(page()).toBe(true)
    const reopened = store.capture('dialog:1')
    expect(reopened()).toBe(true)
    store.reset()
    expect(reopened()).toBe(false)
    expect(page()).toBe(false)
    expect(store.capture()()).toBe(true)
  })
  it('原按钮再次操作成功只清除该组件对应入口', () => {
    const store = useFeedbackStore()
    store.report('网络中断', vi.fn(), '重试收藏', 'one')
    store.report('网络中断', vi.fn(), '重试收藏', 'two')
    store.report('网络中断', vi.fn(), '重试点赞', 'one')
    store.resolve('one', '重试收藏')
    expect(store.failures[0]!.actions.map(action => [action.owner, action.label]))
      .toEqual([['two', '重试收藏'], ['one', '重试点赞']])
  })
})
