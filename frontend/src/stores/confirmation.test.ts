import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { useConfirmationStore } from './confirmation'

let store: ReturnType<typeof useConfirmationStore>
const options = { title: '删除记录？', message: '删除后无法恢复。', confirmLabel: '删除记录' }

beforeEach(() => {
  setActivePinia(createPinia())
  store = useConfirmationStore()
})
afterEach(() => store.$dispose())

describe('站内确认请求', () => {
  it('确认后先收起弹窗，再继续原操作，重复回答只执行一次', async () => {
    const action = vi.fn()
    const result = store.ask(options).then((accepted) => accepted && action())
    expect(store.request).toMatchObject({ ...options, cancelLabel: '取消', tone: 'default' })
    store.answer(true)
    expect(store.request).toBeUndefined()
    expect(action).not.toHaveBeenCalled()
    store.answer(true)
    await result
    expect(action).toHaveBeenCalledOnce()
  })

  it('取消不会继续执行写入', async () => {
    const action = vi.fn()
    const result = store.ask(options).then((accepted) => accepted && action())
    store.cancel()
    await result
    expect(action).not.toHaveBeenCalled()
    expect(store.request).toBeUndefined()
  })

  it('同时重复请求直接返回取消，不替换当前问题或排队', async () => {
    const first = store.ask(options)
    expect(await store.ask({ title: '另一个动作', message: '不应排队' })).toBe(false)
    expect(store.request?.title).toBe(options.title)
    store.answer(true)
    expect(await first).toBe(true)
    await nextTick()
    expect(store.request).toBeUndefined()
  })

  it('一次取消之后仍能正常发起新请求', async () => {
    const first = store.ask(options)
    store.cancel()
    expect(await first).toBe(false)
    const second = store.ask({ ...options, cancelLabel: '继续编辑', tone: 'danger' })
    expect(store.request?.cancelLabel).toBe('继续编辑')
    store.answer(true)
    expect(await second).toBe(true)
  })

  it('作用域销毁取消未完成请求，不留下悬挂 Promise', async () => {
    const result = store.ask(options)
    store.$dispose()
    expect(await result).toBe(false)
  })
})
