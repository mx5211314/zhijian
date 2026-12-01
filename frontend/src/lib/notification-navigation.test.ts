import { afterEach, describe, expect, it, vi } from 'vitest'
import type { RouteLocationNormalizedLoaded, Router } from 'vue-router'
import { closeNotificationLocation, notificationBackground, notificationId, notificationLocation, waitForNotificationTarget } from './notification-navigation'

afterEach(() => vi.unstubAllGlobals())
describe('通知地址与返回', () => {
  it('保留当前分类和筛选，只加入通知编号并记录来源', () => {
    const route = { path: '/notifications', query: { tab: 'responses', filter: 'unread' }, hash: '#list', fullPath: '/notifications?tab=responses&filter=unread#list' } as unknown as RouteLocationNormalizedLoaded
    expect(notificationLocation(route, 27)).toEqual({ path: '/notifications', query: { tab: 'responses', filter: 'unread', notification: '27' }, hash: '#list', state: { notificationReturn: route.fullPath } })
    expect(route.query.notification).toBeUndefined()
    expect(notificationBackground('http://localhost/notifications?tab=responses&notification=27#list')).toBe('/notifications?tab=responses#list')
    for (const value of [undefined, ['7'], '-1', '0', '1.5', '7extra', '9007199254740992']) expect(notificationId(value)).toBeUndefined()
    expect(notificationId('27')).toBe(27)
  })
  it('从列表打开时回退历史，直接访问通知时替换为同一分类', () => {
    const route = { path: '/notifications', query: { tab: 'responses', notification: '27' }, hash: '' } as unknown as RouteLocationNormalizedLoaded
    const router = { resolve: vi.fn().mockReturnValue({ fullPath: '/notifications?tab=responses' }), back: vi.fn(), replace: vi.fn() }
    const state = { notificationReturn: '/notifications?tab=responses' }
    vi.stubGlobal('window', { history: { state } })
    closeNotificationLocation(router as unknown as Router, route)
    expect(router.back).toHaveBeenCalledOnce()
    expect(router.replace).not.toHaveBeenCalled()
    state.notificationReturn = '/circles/5'
    closeNotificationLocation(router as unknown as Router, route)
    expect(router.replace).toHaveBeenCalledWith({ path: '/notifications', query: { tab: 'responses' }, hash: '' })
  })
})

function visibilityEnvironment() {
  const frames = new Map<number, FrameRequestCallback>(); let sequence = 0
  const document = Object.assign(new EventTarget(), { visibilityState: 'visible' })
  const window = Object.assign(new EventTarget(), { innerHeight: 800, innerWidth: 1200, getComputedStyle: () => ({ visibility: 'visible' }) })
  vi.stubGlobal('document', document); vi.stubGlobal('window', window)
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => { frames.set(++sequence, fn); return sequence })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id))
  const bounds = { top: 100, bottom: 700, left: 200, right: 1000, width: 800, height: 600 }
  const target = { top: 300, bottom: 400, left: 220, right: 980, width: 760, height: 100 }
  const dialog = { open: true }
  const container = Object.assign(new EventTarget(), { isConnected: true, getBoundingClientRect: () => bounds })
  const element = { isConnected: true, getBoundingClientRect: () => target, closest: () => dialog }
  const draw = () => { for (const [id, callback] of [...frames]) { frames.delete(id); callback(0) } }
  return { document, container, element, target, dialog, draw }
}
describe('真正显示内容后确认已读', () => {
  it('等待两帧，后台页面或尚未滚动到目标时保持等待', async () => {
    const env = visibilityEnvironment(), controller = new AbortController(), result = vi.fn()
    env.document.visibilityState = 'hidden'
    const promise = waitForNotificationTarget(env.container as unknown as HTMLElement, env.element as unknown as HTMLElement, controller.signal).then(result)
    env.draw(); env.draw(); await Promise.resolve()
    expect(result).not.toHaveBeenCalled()
    env.document.visibilityState = 'visible'; env.target.top = 900; env.target.bottom = 1000
    env.document.dispatchEvent(new Event('visibilitychange')); env.draw(); env.draw(); await Promise.resolve()
    expect(result).not.toHaveBeenCalled()
    env.target.top = 500; env.target.bottom = 600
    env.container.dispatchEvent(new Event('scroll')); env.draw(); await Promise.resolve()
    expect(result).not.toHaveBeenCalled()
    env.draw(); await promise
    expect(result).toHaveBeenCalledExactlyOnceWith(true)
  })
  it('提前关闭、取消或目标已移出 DOM 时不会确认可见', async () => {
    const env = visibilityEnvironment(), controller = new AbortController()
    const promise = waitForNotificationTarget(env.container as unknown as HTMLElement, env.element as unknown as HTMLElement, controller.signal)
    env.draw(); controller.abort(); env.draw()
    await expect(promise).resolves.toBe(false)
    env.element.isConnected = false
    const removed = waitForNotificationTarget(env.container as unknown as HTMLElement, env.element as unknown as HTMLElement, new AbortController().signal)
    env.draw(); env.draw()
    await expect(removed).resolves.toBe(false)
  })
})
