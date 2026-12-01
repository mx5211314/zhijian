import { describe, expect, it } from 'vitest'
import {
  approximateCoordinate,
  groupFootprints,
  locationKey,
  projectLocation,
  routeSegments,
  unprojectLocation,
  type Footprint,
} from './footprints'
const footprint = (values: Partial<Footprint> = {}): Footprint => ({
  id: 1,
  circleId: 2,
  creatorId: 3,
  title: '一起散步',
  story: '',
  label: '杭州',
  precision: 'CITY',
  latitude: 30,
  longitude: 120,
  occurredOn: null,
  post: null,
  activity: null,
  revision: 0,
  canManage: true,
  ...values,
})
describe('足迹地图', () => {
  it('模糊精度不保留细节，负数和后端四舍五入一致', () => {
    expect(approximateCoordinate(30.2675, 'CITY')).toBe(30)
    expect(approximateCoordinate(30.2675, 'AREA')).toBe(30.3)
    expect(approximateCoordinate(-30.25, 'AREA')).toBe(-30.3)
    expect(approximateCoordinate(30.267583, 'PLACE')).toBe(30.26758)
    expect(approximateCoordinate(-0.01, 'CITY')).toBe(0)
  })
  it('同地跨时间聚合并把未标日期放后面，不合并不同精度或不同地点', () => {
    const rows = [
      footprint(),
      footprint({ id: 2, label: ' 杭州 ', occurredOn: '2025-03-10' }),
      footprint({ id: 3, occurredOn: '2026-01-01' }),
      footprint({ id: 4, precision: 'AREA' }),
      footprint({ id: 5, label: '苏州' }),
    ]
    const result = groupFootprints(rows)
    expect(result).toHaveLength(3)
    expect(result[0]!.items.map((row) => row.id)).toEqual([3, 2, 1])
    expect(locationKey(footprint({ label: 'Ａ B' }))).toBe(
      locationKey(footprint({ label: 'a  b' })),
    )
  })
  it('地图投影能还原并限制范围', () => {
    const point = projectLocation(30.26, 120.12)
    expect(unprojectLocation(point.x, point.y).latitude).toBeCloseTo(30.26)
    expect(unprojectLocation(point.x, point.y).longitude).toBeCloseTo(120.12)
    expect(unprojectLocation(-100, -100)).toEqual({ latitude: 90, longitude: -180 })
  })
  it('跨日期变更线的路线在边缘分段，避免横穿整个地图', () => {
    const result = routeSegments([
      { latitude: 35, longitude: 170 },
      { latitude: 35, longitude: -170 },
    ])
    expect(result).toHaveLength(2)
    expect(result[0]).toContain('L1200,')
    expect(result[1]).toMatch(/^M0,/)
  })
})
