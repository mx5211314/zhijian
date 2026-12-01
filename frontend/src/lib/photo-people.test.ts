import { describe, expect, it, vi } from 'vitest'
const requests = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }))
vi.mock('./api', () => ({ http: requests }))
import {
  containedPhoto,
  peopleAccessLost,
  personValue,
  photoPeople,
  photoPoint,
} from './photo-people'

describe('照片人物定位', () => {
  it('按原图比例扣除横向和纵向留白，缩放后位置一致', () => {
    const wide = containedPhoto({ left: 0, top: 0, width: 800, height: 400 }, 800, 800)
    expect(wide).toEqual({ left: 200, top: 0, width: 400, height: 400 })
    expect(photoPoint(300, 300, wide)).toEqual({ x: 2500, y: 7500 })
    const narrow = containedPhoto({ left: 0, top: 0, width: 320, height: 500 }, 800, 800)
    expect(narrow).toEqual({ left: 0, top: 90, width: 320, height: 320 })
    expect(photoPoint(80, 330, narrow)).toEqual({ x: 2500, y: 7500 })
  })
  it('留白不可标记，边缘位置有效，未载入照片不计算', () => {
    const fit = { left: 20, top: 30, width: 100, height: 200 }
    expect(photoPoint(19, 40, fit)).toBeUndefined()
    expect(photoPoint(30, 231, fit)).toBeUndefined()
    expect(photoPoint(20, 30, fit)).toEqual({ x: 0, y: 0 })
    expect(photoPoint(120, 230, fit)).toEqual({ x: 10000, y: 10000 })
    expect(photoPoint(0, 0, containedPhoto(fit, 0, 0))).toBeUndefined()
  })
  it('圈友和同名自由称呼使用不同的筛选值', () => {
    expect(personValue({ userId: 7, name: '小林' })).toBe('user:7')
    expect(personValue({ name: '小林' })).toBe('name:小林')
  })
})
describe('照片人物请求与权限失效', () => {
  it('请求复用受保护 API，筛选和中止信号完整传递', async () => {
    for (const request of Object.values(requests)) request.mockResolvedValue({ data: {} })
    const signal = new AbortController().signal
    await photoPeople.get('a/b', signal)
    expect(requests.get).toHaveBeenLastCalledWith('/photos/a%2Fb/people', { signal })
    await photoPeople.add('p', { x: 50, y: 90, userId: 7 }, signal)
    expect(requests.post).toHaveBeenLastCalledWith(
      '/photos/p/people',
      { x: 50, y: 90, userId: 7 },
      { signal },
    )
    await photoPeople.confirm('p', 8, signal)
    expect(requests.post).toHaveBeenLastCalledWith('/photos/p/people/8/confirm', {}, { signal })
    await photoPeople.remove('p', 8, signal)
    expect(requests.delete).toHaveBeenLastCalledWith('/photos/p/people/8', { signal })
    await photoPeople.story('p', { story: '左边是我', revision: 2 }, signal)
    expect(requests.put).toHaveBeenLastCalledWith(
      '/photos/p/group-story',
      { story: '左边是我', revision: 2 },
      { signal },
    )
    await photoPeople.photos(3, { userId: 7, pendingMine: true, month: '2018-08' }, 'edge', signal)
    expect(requests.get).toHaveBeenLastCalledWith('/circles/3/people-photos', {
      params: { userId: 7, pendingMine: true, month: '2018-08', cursor: 'edge' },
      signal,
    })
  })
  it('明确权限失效清除数据，冲突和断网可以保留编辑', () => {
    for (const status of [401, 403, 404])
      expect(peopleAccessLost({ isAxiosError: true, response: { status } })).toBe(true)
    expect(peopleAccessLost({ isAxiosError: true, response: { status: 409 } })).toBe(false)
    expect(peopleAccessLost(new Error('网络错误'))).toBe(false)
  })
})
