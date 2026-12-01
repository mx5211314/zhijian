import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useSpaceStore } from './space'
import { useFeedbackStore } from './feedback'

vi.mock('../lib/api', () => ({ api: {}, errorMessage: (cause: Error) => cause.message }))
beforeEach(() => { setActivePinia(createPinia()); vi.useFakeTimers() })
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers() })

describe('Toast 去重与重要错误隔离', () => {
  it('相同提示不重弹，也不因重复而延长可见时间', () => {
    const space = useSpaceStore()
    space.message('操作成功')
    const id = space.toast!.id
    vi.advanceTimersByTime(3000)
    space.message('操作成功')
    expect(space.toast!.id).toBe(id)
    vi.advanceTimersByTime(1200)
    expect(space.toast).toBeUndefined()
  })
  it('不同提示可更新，同一毫秒产生不同标识，旧计时器不清掉新提示', () => {
    const space = useSpaceStore()
    space.message('第一条')
    const id = space.toast!.id
    space.message('第二条')
    expect(space.toast!.id).not.toBe(id)
    vi.advanceTimersByTime(3000)
    space.message('第三条')
    vi.advanceTimersByTime(1200)
    expect(space.toast!.text).toBe('第三条')
  })
  it('成功 Toast 和计时结束不覆盖常驻错误，退出清除旧提示和回调', () => {
    const space = useSpaceStore(), feedback = useFeedbackStore()
    feedback.report('网络中断', vi.fn())
    space.message('其他操作成功')
    vi.advanceTimersByTime(10000)
    expect(feedback.failures).toHaveLength(1)
    space.reset()
    expect(feedback.failures).toHaveLength(0)
    space.message('其他操作成功')
    expect(space.toast).toBeDefined()
  })
})
