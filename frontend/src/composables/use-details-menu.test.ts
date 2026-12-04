import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRenderer, h } from 'vue'
import { useDetailsMenu } from './use-details-menu'

const renderer = createRenderer<object, object>({
  patchProp: () => {},
  insert: () => {},
  remove: () => {},
  createElement: () => ({}),
  createText: () => ({}),
  createComment: () => ({}),
  setText: () => {},
  setElementText: () => {},
  parentNode: () => null,
  nextSibling: () => null,
})

class FakeNode {
  children: FakeNode[] = []
  contains(node: unknown): boolean {
    return node === this || this.children.some((child) => child.contains(node))
  }
}

class FakeElement extends FakeNode {
  tag: string
  disabled = false
  focus = vi.fn()
  constructor(tag: string, disabled = false) {
    super()
    this.tag = tag
    this.disabled = disabled
  }
  closest(selector: string): FakeElement | null {
    if (selector.includes('summary') && this.tag === 'summary') return this
    if (selector.includes('button:not(:disabled)') && this.tag === 'button' && !this.disabled)
      return this
    if (selector.includes('a[href]') && this.tag === 'a') return this
    return null
  }
}

class FakeDetailsElement extends FakeElement {
  open = false
  summary: FakeElement
  constructor(summary: FakeElement) {
    super('details')
    this.summary = summary
    this.children.push(summary)
  }
  querySelector(selector: string) {
    return selector === 'summary' ? this.summary : null
  }
}

describe('useDetailsMenu', () => {
  const listeners = new Map<string, Set<{ fn: (event: unknown) => void; capture?: boolean }>>()
  let activeElement: unknown = null
  const body = new FakeElement('body')

  beforeEach(() => {
    listeners.clear()
    activeElement = body
    vi.stubGlobal('Node', FakeNode)
    vi.stubGlobal('Element', FakeElement)
    vi.stubGlobal('HTMLDetailsElement', FakeDetailsElement)
    vi.stubGlobal('document', {
      body,
      get activeElement() {
        return activeElement
      },
      addEventListener(type: string, handler: (event: unknown) => void, capture?: boolean) {
        if (!listeners.has(type)) listeners.set(type, new Set())
        listeners.get(type)!.add({ fn: handler, capture })
      },
      removeEventListener(type: string, handler: (event: unknown) => void, capture?: boolean) {
        for (const entry of listeners.get(type) ?? []) {
          if (entry.fn === handler && entry.capture === capture) listeners.get(type)!.delete(entry)
        }
      },
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  function setup() {
    let api!: ReturnType<typeof useDetailsMenu>
    const app = renderer.createApp({
      setup() {
        api = useDetailsMenu()
        return () => h('div')
      },
    })
    app.mount({})
    return { api, unmount: () => app.unmount() }
  }

  it('点外关闭、Escape 关闭归还焦点、点击有效操作项自动收起并在卸载时移除监听', () => {
    const { api, unmount } = setup()
    const summary = new FakeElement('summary')
    const action = new FakeElement('button')
    const disabled = new FakeElement('button', true)
    const outside = new FakeElement('button')
    const details = new FakeDetailsElement(summary)
    details.children.push(action, disabled)
    api.bind(details as unknown as Element)

    // 点击菜单外部收起（捕获阶段 click），不抢焦点
    details.open = true
    const clickEntries = [...(listeners.get('click') ?? [])]
    expect(clickEntries.some((entry) => entry.capture === true)).toBe(true)
    clickEntries.forEach((entry) => entry.fn({ target: outside }))
    expect(details.open).toBe(false)
    expect(summary.focus).not.toHaveBeenCalled()

    // 点击禁用按钮不收起
    details.open = true
    api.onClick({ target: disabled } as unknown as MouseEvent)
    expect(details.open).toBe(true)

    // 点击有效按钮收起并在焦点位于菜单内时归还给 summary
    activeElement = action
    api.onClick({ target: action } as unknown as MouseEvent)
    expect(details.open).toBe(false)
    expect(summary.focus).toHaveBeenCalledTimes(1)

    // Escape 阻止冒泡并归还焦点
    details.open = true
    const preventDefault = vi.fn()
    const stopPropagation = vi.fn()
    api.onKeydown({
      key: 'Escape',
      preventDefault,
      stopPropagation,
    } as unknown as KeyboardEvent)
    expect(details.open).toBe(false)
    expect(preventDefault).toHaveBeenCalledOnce()
    expect(stopPropagation).toHaveBeenCalledOnce()
    expect(summary.focus).toHaveBeenCalledTimes(2)

    // 卸载时清理全局监听
    unmount()
    expect(listeners.get('click')?.size ?? 0).toBe(0)
  })
})
