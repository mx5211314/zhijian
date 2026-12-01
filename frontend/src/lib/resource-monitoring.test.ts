import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it, vi } from 'vitest'

const source = readFileSync(new URL('../../public/monitoring.js', import.meta.url), 'utf8')
function setup() {
  const listeners: Record<string, (event: unknown) => void> = {}
  const state = {
    callback: undefined as ((list: unknown) => void) | undefined,
    flush: undefined as (() => Promise<void>) | undefined,
  }
  const fetch = vi
    .fn()
    .mockImplementation(async (url: string) =>
      url.endsWith('/csrf')
        ? { ok: true, json: async () => ({ headerName: 'X-CSRF-TOKEN', token: 'safe-token' }) }
        : { ok: true, status: 204 },
    )
  const navigator = { onLine: true },
    document = { hidden: false }
  const window = {
    addEventListener: (name: string, callback: (event: unknown) => void) => {
      listeners[name] = callback
    },
    setInterval: (callback: () => Promise<void>) => {
      state.flush = callback
    },
  }
  class PerformanceObserver {
    constructor(callback: (list: unknown) => void) {
      state.callback = callback
    }
    observe() {}
  }
  runInNewContext(source, {
    window,
    navigator,
    document,
    fetch,
    PerformanceObserver,
    URL,
    location: { href: 'https://between.test/login', origin: 'https://between.test' },
  })
  const entry = (name: string, type = 'script', status = 200, start = 100) =>
    state.callback?.({
      getEntries: () => [
        { name, initiatorType: type, responseStatus: status, startTime: start, duration: 20 },
      ],
    })
  const event = (name: string, type: string, tag = 'SCRIPT', timeStamp = 121) =>
    listeners[type]?.({ type, timeStamp, target: { tagName: tag, src: name } })
  const flush = async () => {
    await state.flush?.()
    for (let i = 0; i < 8; i++) await Promise.resolve()
  }
  const samples = () =>
    fetch.mock.calls
      .filter(([url]) => url.endsWith('/resources'))
      .map(([, options]) => JSON.parse(options.body).samples)
      .flat()
  return { entry, event, flush, samples, fetch, navigator, document }
}
describe('独立资源监控脚本', () => {
  it('入口失败也可上报，完成和失败事件去重且不传路径', async () => {
    const s = setup()
    s.entry('https://between.test/assets/app-secret.js')
    s.event('https://between.test/assets/app-secret.js', 'load')
    s.event('https://between.test/assets/broken.js?token=private', 'error')
    s.entry('https://between.test/assets/broken.js?token=private', 'script', 404)
    await s.flush()
    expect(s.samples()).toEqual([{ kind: 'SCRIPT', loaded: 1, failed: 1 }])
    expect(JSON.stringify(s.fetch.mock.calls)).not.toContain('private')
    expect(JSON.stringify(s.fetch.mock.calls)).not.toContain('app-secret')
  })
  it('离线、API、第三方和 blob 不进入统计', async () => {
    const s = setup()
    s.entry('https://outside.test/tracker.js')
    s.entry('https://between.test/api/media/private', 'img')
    s.entry('blob:https://between.test/private', 'img')
    s.navigator.onLine = false
    s.event('/assets/offline.js', 'error')
    s.navigator.onLine = true
    await s.flush()
    expect(s.fetch).not.toHaveBeenCalled()
  })
  it('类别、批次数量有界，隐藏页暂停且没有失败重试循环', async () => {
    const s = setup()
    for (let i = 0; i < 300; i++) s.event('/assets/' + i + '.js', 'error', 'SCRIPT', i * 1000)
    s.document.hidden = true
    await s.flush()
    expect(s.fetch).not.toHaveBeenCalled()
    s.document.hidden = false
    await s.flush()
    expect(s.samples()).toEqual([{ kind: 'SCRIPT', loaded: 0, failed: 200 }])
    await s.flush()
    expect(s.fetch).toHaveBeenCalledTimes(2)
  })
  it('重复加载同一 URL 仍作为新尝试，字体独立分类', async () => {
    const s = setup()
    s.entry('https://between.test/image.png', 'img', 200, 100)
    s.event('/image.png', 'load', 'IMG', 121)
    s.entry('https://between.test/image.png', 'img', 200, 2000)
    s.event('/image.png', 'load', 'IMG', 2021)
    s.entry('https://between.test/assets/a.woff2', 'css')
    await s.flush()
    expect(s.samples()).toContainEqual({ kind: 'IMAGE', loaded: 2, failed: 0 })
    expect(s.samples()).toContainEqual({ kind: 'FONT', loaded: 1, failed: 0 })
  })
})
