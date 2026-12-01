import { http } from './api'

export type LocationPrecision = 'CITY' | 'AREA' | 'PLACE'
export interface FootprintReference {
  id: number
  title: string
  kind: 'post' | 'activity'
}
export interface FootprintInput {
  title: string
  story: string
  label: string
  precision: LocationPrecision
  latitude: number
  longitude: number
  occurredOn: string | null
  postId: number | null
  activityId: number | null
}
export interface Footprint extends Omit<FootprintInput, 'postId' | 'activityId'> {
  id: number
  circleId: number
  creatorId: number
  revision: number
  canManage: boolean
  post: FootprintReference | null
  activity: FootprintReference | null
}
export interface FootprintRouteInput {
  title: string
  description: string
  footprintIds: number[]
}
export interface FootprintRoute {
  id: number
  circleId: number
  title: string
  description: string
  stops: Footprint[]
  revision: number
  canManage: boolean
}
export interface FootprintGroup {
  key: string
  label: string
  precision: LocationPrecision
  latitude: number
  longitude: number
  items: Footprint[]
}
export const precisionLabels: Record<LocationPrecision, string> = {
  CITY: '城市',
  AREA: '区域',
  PLACE: '具体地点',
}
export const precisionHints: Record<LocationPrecision, string> = {
  CITY: '只留下城市范围，坐标会模糊到约 1° 网格。地点名请填写城市。',
  AREA: '记住一片区域，坐标会模糊到约 0.1° 网格。地点名请填写区域。',
  PLACE: '保留你选中的具体地点，适合公园、车站或那家小店。',
}
export function approximateCoordinate(value: number, precision: LocationPrecision) {
  const scale = precision === 'CITY' ? 1 : precision === 'AREA' ? 10 : 100000
  return (Math.sign(value) * Math.round((Math.abs(value) + Number.EPSILON) * scale)) / scale || 0
}
export function locationKey(
  item: Pick<Footprint, 'precision' | 'label' | 'latitude' | 'longitude'>,
) {
  const label = item.label.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase()
  return JSON.stringify([
    item.precision,
    label,
    approximateCoordinate(item.latitude, item.precision),
    approximateCoordinate(item.longitude, item.precision),
  ])
}
export function groupFootprints(items: Footprint[]): FootprintGroup[] {
  const groups = new Map<string, FootprintGroup>()
  for (const item of items) {
    const key = locationKey(item)
    let group = groups.get(key)
    if (!group) {
      group = {
        key,
        label: item.label,
        precision: item.precision,
        latitude: item.latitude,
        longitude: item.longitude,
        items: [],
      }
      groups.set(key, group)
    }
    group.items.push(item)
  }
  for (const group of groups.values())
    group.items.sort(
      (a, b) => (b.occurredOn ?? '').localeCompare(a.occurredOn ?? '') || b.id - a.id,
    )
  return [...groups.values()].sort(
    (a, b) =>
      (b.items[0]?.occurredOn ?? '').localeCompare(a.items[0]?.occurredOn ?? '') ||
      a.label.localeCompare(b.label, 'zh-CN'),
  )
}
export const projectLocation = (latitude: number, longitude: number) => ({
  x: ((longitude + 180) * 1200) / 360,
  y: ((90 - latitude) * 600) / 180,
})
export const unprojectLocation = (x: number, y: number) => ({
  latitude: Math.max(-90, Math.min(90, 90 - (y * 180) / 600)),
  longitude: Math.max(-180, Math.min(180, (x * 360) / 1200 - 180)),
})
export function routeSegments(stops: Pick<Footprint, 'latitude' | 'longitude'>[]) {
  const paths: string[] = []
  for (let i = 1; i < stops.length; i++) {
    const from = projectLocation(stops[i - 1]!.latitude, stops[i - 1]!.longitude),
      to = projectLocation(stops[i]!.latitude, stops[i]!.longitude)
    if (Math.abs(to.x - from.x) <= 600) paths.push(`M${from.x},${from.y}L${to.x},${to.y}`)
    else {
      const endX = to.x > from.x ? to.x - 1200 : to.x + 1200,
        edge = endX < 0 ? 0 : 1200
      const edgeY = from.y + ((to.y - from.y) * (edge - from.x)) / (endX - from.x)
      paths.push(
        `M${from.x},${from.y}L${edge},${edgeY}`,
        `M${1200 - edge},${edgeY}L${to.x},${to.y}`,
      )
    }
  }
  return paths
}
const base = (circleId: number) => `/circles/${circleId}/footprints`
export const footprintsApi = {
  list: (circleId: number, signal?: AbortSignal) =>
    http.get<{ items: Footprint[]; limit: number }>(base(circleId), { signal }).then((r) => r.data),
  create: (circleId: number, content: FootprintInput, requestKey: string) =>
    http.post<Footprint>(base(circleId), { content, requestKey }).then((r) => r.data),
  edit: (circleId: number, id: number, content: FootprintInput, revision: number) =>
    http.patch<Footprint>(`${base(circleId)}/${id}`, { content, revision }).then((r) => r.data),
  remove: (circleId: number, id: number, revision: number) =>
    http.delete(`${base(circleId)}/${id}`, { params: { revision } }),
  references: (
    circleId: number,
    kind: 'post' | 'activity',
    search: string,
    cursor?: number,
    signal?: AbortSignal,
  ) =>
    http
      .get<{ items: FootprintReference[]; nextCursor: number | null }>(
        `${base(circleId)}/references`,
        { params: { kind, search, cursor }, signal },
      )
      .then((r) => r.data),
  routes: (circleId: number, signal?: AbortSignal) =>
    http.get<FootprintRoute[]>(`${base(circleId)}/routes`, { signal }).then((r) => r.data),
  createRoute: (circleId: number, content: FootprintRouteInput, requestKey: string) =>
    http
      .post<FootprintRoute>(`${base(circleId)}/routes`, { content, requestKey })
      .then((r) => r.data),
  editRoute: (circleId: number, id: number, content: FootprintRouteInput, revision: number) =>
    http
      .patch<FootprintRoute>(`${base(circleId)}/routes/${id}`, { content, revision })
      .then((r) => r.data),
  removeRoute: (circleId: number, id: number, revision: number) =>
    http.delete(`${base(circleId)}/routes/${id}`, { params: { revision } }),
}
