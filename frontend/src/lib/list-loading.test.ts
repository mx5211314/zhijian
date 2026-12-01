import { describe, expect, it } from 'vitest'
import { AxiosError } from 'axios'
import { accessLost, afterListPaint, mergePage } from './list-loading'

describe('列表公共加载规则', () => {
  it('追加去重保留原顺序，并采用新快照的数据', () => {
    expect(mergePage([{ id: 2, value: '旧' }, { id: 1, value: '一' }], [{ id: 2, value: '新' }, { id: 3, value: '三' }]))
      .toEqual([{ id: 2, value: '新' }, { id: 1, value: '一' }, { id: 3, value: '三' }])
  })
  it.each([401, 403, 404, 500])("HTTP %i 仅在访问权限失效时清空", status => {
    const error = new AxiosError('失败')
    Object.assign(error, { response: { status } })
    expect(accessLost(error)).toBe(status !== 500)
    expect(accessLost(new Error('网络失败'))).toBe(false)
  })
  it('取消后无需等待绘制计时器即可结束', async () => {
    const controller = new AbortController()
    const waiting = afterListPaint(controller.signal)
    controller.abort()
    await waiting
  })
})
