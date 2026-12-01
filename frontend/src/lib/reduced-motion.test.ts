import { afterEach, describe, expect, it, vi } from 'vitest'
import { prefersReducedMotion } from './reduced-motion'

afterEach(() => vi.unstubAllGlobals())
describe('减少动态偏好', () => {
  it.each([[false, false, false], [true, false, true], [false, true, true], [true, true, true]])(
    '设备设置 %s、系统设置 %s 时结果为 %s', (device, system, expected) => {
      vi.stubGlobal('document', { documentElement: { hasAttribute: () => device } })
      vi.stubGlobal('window', { matchMedia: () => ({ matches: system }) })
      expect(prefersReducedMotion()).toBe(expected)
    },
  )
  it('服务端渲染与不支持媒体查询的环境安全回退', () => {
    vi.stubGlobal('document', undefined)
    vi.stubGlobal('window', undefined)
    expect(prefersReducedMotion()).toBe(false)
  })
})
