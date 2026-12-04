import { afterEach, describe, expect, it, vi } from 'vitest'
import { createRenderer, h, nextTick, reactive, ssrContextKey, type Ref } from 'vue'
import CoverPositionPreview from './CoverPositionPreview.vue'

const renderer = createRenderer<object, object>({
  patchProp: () => {}, insert: () => {}, remove: () => {}, createElement: () => ({}),
  createText: () => ({}), createComment: () => ({}), setText: () => {},
  setElementText: () => {}, parentNode: () => null, nextSibling: () => null,
})
const unmounts: (() => void)[] = []
afterEach(() => unmounts.splice(0).forEach(fn => fn()))
type State = { photo: Ref<HTMLImageElement>; dragging: Ref<boolean>; start: (e: PointerEvent) => void; move: (e: PointerEvent) => void; end: (e: PointerEvent) => void }
function setup(width = 400, height = 200, naturalWidth = 800, naturalHeight = 800) {
  let state!: State
  const props = reactive({ src: '/photo.jpg', alt: '照片', modelValue: 50, disabled: false, 'onUpdate:modelValue': (_value: number) => {} })
  const emit = vi.fn()
  const app = renderer.createApp({ setup() {
    state = CoverPositionPreview.setup!(props, { expose: () => {}, emit } as never) as unknown as State
    return () => h('div')
  } })
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount({})
  unmounts.push(() => app.unmount())
  state.photo.value = { naturalWidth, naturalHeight } as HTMLImageElement
  const element = { getBoundingClientRect: () => ({ width, height }), setPointerCapture: vi.fn(), hasPointerCapture: vi.fn(() => true), releasePointerCapture: vi.fn() }
  const event = (clientY: number, pointerId = 1) => ({ currentTarget: element, pointerId, clientY, button: 0, isPrimary: true, preventDefault: vi.fn() }) as unknown as PointerEvent
  return { state, props, emit, element, event }
}
describe('封面拖动', () => {
  it('按实际裁切余量换算方向和位移，越界限制在首尾', () => {
    const { state, emit, event, element } = setup()
    state.start(event(100))
    state.move(event(50))
    expect(emit).toHaveBeenLastCalledWith('update:modelValue', 75)
    state.move(event(-500))
    expect(emit).toHaveBeenLastCalledWith('update:modelValue', 100)
    state.move(event(500))
    expect(emit).toHaveBeenLastCalledWith('update:modelValue', 0)
    state.end(event(500))
    expect(state.dragging.value).toBe(false)
    expect(element.releasePointerCapture).toHaveBeenCalledWith(1)
    emit.mockClear()
    state.move(event(0))
    expect(emit).not.toHaveBeenCalled()
  })
  it('图片没有上下裁切余量时不更改位置，其他指针不干扰', () => {
    const flat = setup(400, 200, 800, 200)
    flat.state.start(flat.event(100))
    flat.state.move(flat.event(0))
    expect(flat.state.dragging.value).toBe(false)
    expect(flat.emit).not.toHaveBeenCalled()
    const active = setup()
    active.state.start(active.event(100))
    active.state.move(active.event(20, 2))
    active.state.end(active.event(20, 2))
    expect(active.state.dragging.value).toBe(true)
    expect(active.emit).not.toHaveBeenCalled()
  })
  it('上传保存禁用或换图时终止拖动，禁用期间不发出位置更新', async () => {
    const { state, props, emit, event } = setup()
    state.start(event(100))
    props.disabled = true
    state.move(event(0))
    expect(emit).not.toHaveBeenCalled()
    await nextTick()
    expect(state.dragging.value).toBe(false)
    props.disabled = false
    await nextTick()
    state.start(event(100))
    props.src = '/another.jpg'
    await nextTick()
    expect(state.dragging.value).toBe(false)
  })
})
