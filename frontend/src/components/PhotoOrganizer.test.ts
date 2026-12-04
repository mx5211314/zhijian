import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRenderer, h, nextTick, reactive, ssrContextKey, type Ref } from 'vue'
import PhotoOrganizer from './PhotoOrganizer.vue'
import type { Media } from '../types'

type State = { removePhoto: (image: Media) => void; restorePhoto: (id: string) => void; removed: Ref<{ image: Media }[]>; recoveryError: Ref<string>; reordering: Ref<boolean>; reorder: (from: number, to: number) => void }
const renderer = createRenderer<object, object>({ patchProp() {}, insert() {}, remove() {}, createElement: () => ({}), createText: () => ({}), createComment: () => ({}), setText() {}, setElementText() {}, parentNode: () => null, nextSibling: () => null })
const unmounts: (() => void)[] = []
function photo(id: string): Media { return { id, url: '/api/media/' + id, width: 1, height: 1, caption: id + '说明' } }
function setup(ids = ['a', 'b', 'c']) {
  const props = reactive({
    modelValue: ids.map(photo),
    disabled: false,
    contextKey: 'one',
    alt: '待发布照片',
    removeLabel: '移除照片',
    'onUpdate:modelValue': (_images: Media[]) => {},
    onRemoved: (_image: Media) => {},
    onRestoring: (_image: Media) => {},
    onExpired: (_image: Media) => {},
  })
  const events = vi.fn()
  let state!: State
  const app = renderer.createApp({ setup() {
    state = PhotoOrganizer.setup!(props as never, { expose() {}, emit: (name: string, value: Media[] | Media) => {
      events(name, value)
      if (name === 'update:modelValue') props.modelValue = value as Media[]
    } } as never) as unknown as State
    return () => h('div')
  } })
  app.provide(ssrContextKey, { modules: new Set() }); app.mount({}); unmounts.push(() => app.unmount())
  return { props, state, events }
}
beforeEach(() => { vi.useFakeTimers(); vi.spyOn(console, 'warn').mockImplementation(() => {}) })
afterEach(() => { unmounts.splice(0).forEach((unmount) => unmount()); vi.useRealTimers(); vi.restoreAllMocks() })

describe('照片短时间恢复', () => {
  it('仅排序模式允许移动，禁用和切换对象后不能继续排序', async () => {
    const { state, props, events } = setup()
    state.reorder(0, 1)
    expect(events).not.toHaveBeenCalled()
    state.reordering.value = true
    state.reorder(0, 1)
    expect(props.modelValue.map(item => item.id)).toEqual(['b', 'a', 'c'])
    expect(props.modelValue[1]?.caption).toBe('a说明')
    props.disabled = true
    state.reorder(0, 2)
    expect(props.modelValue.map(item => item.id)).toEqual(['b', 'a', 'c'])
    props.contextKey = 'two'
    await nextTick()
    expect(state.reordering.value).toBe(false)
    props.disabled = false
    state.reorder(0, 2)
    expect(props.modelValue.map(item => item.id)).toEqual(['b', 'a', 'c'])
  })
  it('最后一张也能恢复，保留原说明并通知本机恢复先于列表更新', () => {
    const { state, props, events } = setup(['a'])
    state.removePhoto(props.modelValue[0]!)
    expect(props.modelValue).toEqual([])
    expect(state.removed.value).toHaveLength(1)
    events.mockClear()
    state.restorePhoto('a')
    expect(props.modelValue).toEqual([photo('a')])
    expect(events.mock.calls.map(([name]) => name)).toEqual(['restoring', 'update:modelValue', 'expired'])
  })
  it('恢复合并当前列表，不覆盖新增、排序或其他照片说明', () => {
    const { state, props } = setup()
    state.removePhoto(props.modelValue[1]!)
    props.modelValue = [photo('c'), { ...photo('a'), caption: '新的说明' }, photo('d')]
    state.restorePhoto('b')
    expect(props.modelValue.map((item) => item.id)).toEqual(['b', 'c', 'a', 'd'])
    expect(props.modelValue[2]?.caption).toBe('新的说明')
    expect(props.modelValue[0]?.caption).toBe('b说明')
  })
  it('多张移除可以分别恢复并还原顺序', () => {
    const { state, props } = setup()
    state.removePhoto(props.modelValue[1]!)
    state.removePhoto(props.modelValue[0]!)
    state.restorePhoto('a'); state.restorePhoto('b')
    expect(props.modelValue.map((item) => item.id)).toEqual(['a', 'b', 'c'])
  })
  it('满六张时拒绝恢复，禁用期间不修改列表', () => {
    const { state, props } = setup(['a'])
    state.removePhoto(props.modelValue[0]!)
    props.modelValue = ['b', 'c', 'd', 'e', 'f', 'g'].map(photo)
    state.restorePhoto('a')
    expect(state.recoveryError.value).toContain('6 张')
    expect(props.modelValue).toHaveLength(6)
    props.disabled = true
    state.removePhoto(props.modelValue[0]!)
    expect(props.modelValue).toHaveLength(6)
  })
  it('10 秒到期或切换对象立即释放临时快照', async () => {
    const { state, props, events } = setup(['a'])
    state.removePhoto(props.modelValue[0]!)
    await vi.advanceTimersByTimeAsync(10000)
    state.restorePhoto('a')
    expect(props.modelValue).toEqual([])
    expect(events).toHaveBeenCalledWith('expired', photo('a'))
    props.modelValue = [photo('b')]
    state.removePhoto(props.modelValue[0]!)
    await vi.advanceTimersByTimeAsync(1000)
    props.contextKey = 'two'; await nextTick()
    expect(state.removed.value).toEqual([])
  })
})
