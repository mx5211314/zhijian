import { afterEach, describe, expect, it, vi } from 'vitest'
import { detailTextPreview, lockDetailBackground, revealDetailElement } from './post-detail'

afterEach(() => vi.unstubAllGlobals())
describe('详情长文预览', () => {
  it('短文完整保留，按字符与行数折叠，保留纯文本', () => {
    expect(detailTextPreview('<b>照片与回忆</b>')).toEqual({ text: '<b>照片与回忆</b>', truncated: false })
    expect(detailTextPreview('春天'.repeat(300)).text).toHaveLength(421)
    expect(detailTextPreview(Array.from({ length: 12 }, (_, i) => '第' + i + '行').join('\n')).text.split('\n')).toHaveLength(8)
    expect(detailTextPreview('😀'.repeat(421)).text).toBe('😀'.repeat(420) + '…')
    expect(detailTextPreview('字'.repeat(420)).truncated).toBe(false)
  })
})
function style(initial: Record<string, string> = {}) {
  const values = { ...initial }
  return new Proxy({
    getPropertyValue: (key: string) => values[key] ?? '',
    getPropertyPriority: () => '',
    setProperty: (key: string, value: string) => { values[key] = value },
  }, { set(_target, key, value) { values[String(key)] = value; return true } })
}
describe('详情滚动隔离', () => {
  function environment() {
    const body = { style: style({ position: 'relative', top: '2px', 'padding-right': '4px' }) }
    const root = { style: style(), clientWidth: 1000, hasAttribute: () => false }
    const browser = { scrollX: 0, scrollY: 1350, innerWidth: 1015, location: { href: '/circles/7?tab=memories' }, getComputedStyle: () => ({ paddingRight: '4px' }), scrollTo: vi.fn(), matchMedia: () => ({ matches: true }) }
    vi.stubGlobal('document', { body, documentElement: root }); vi.stubGlobal('window', browser)
    return { body, root, browser }
  }
  it('锁住原背景位置，释放恢复既有样式与精确坐标，重复释放不重放滚动', () => {
    const { body, root, browser } = environment()
    const release = lockDetailBackground()
    expect(body.style.getPropertyValue('top')).toBe('-1350px')
    expect(root.style.getPropertyValue('overflow')).toBe('hidden')
    release(); release()
    expect(body.style.getPropertyValue('position')).toBe('relative')
    expect(body.style.getPropertyValue('top')).toBe('2px')
    expect(body.style.getPropertyValue('padding-right')).toBe('4px')
    expect(root.style.getPropertyValue('overflow')).toBe('')
    expect(browser.scrollTo).toHaveBeenCalledExactlyOnceWith({ left: 0, top: 1350, behavior: 'instant' })
  })
  it('切换地址后只释放锁，不拿旧位置覆盖新页面', () => {
    const { browser } = environment(); const release = lockDetailBackground()
    browser.location.href = '/profile'; release()
    expect(browser.scrollTo).not.toHaveBeenCalled()
  })
  it('定位只移动详情容器并使用防滚动焦点，尊重减少动画偏好', () => {
    const { browser } = environment()
    const container = { clientHeight: 500, scrollTop: 300, getBoundingClientRect: () => ({ top: 100 }), scrollTo: vi.fn() }
    const element = { getBoundingClientRect: () => ({ top: 900, height: 100 }), focus: vi.fn() }
    revealDetailElement(container as unknown as HTMLElement, element as unknown as HTMLElement)
    expect(container.scrollTo).toHaveBeenCalledWith({ top: 900, behavior: 'instant' })
    expect(element.focus).toHaveBeenCalledWith({ preventScroll: true })
    expect(browser.scrollTo).not.toHaveBeenCalled()
  })
})
