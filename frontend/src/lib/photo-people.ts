import { isAxiosError } from 'axios'
import { http } from './api'
import type { CirclePhotoPage } from '../types'

export interface PhotoPerson {
  userId?: number | null
  name: string
}
export interface PhotoPersonTag extends PhotoPerson {
  id: number
  x: number
  y: number
  state: 'NAMED' | 'PENDING' | 'CONFIRMED'
  canConfirm: boolean
  canRemove: boolean
}
export interface PhotoPeopleDetail {
  mediaId: string
  circleId: number
  tags: PhotoPersonTag[]
  members: PhotoPerson[]
  story: string
  revision: number
  canAdd: boolean
  canEditStory: boolean
}
export interface PeoplePhotoFilters {
  userId?: number
  name?: string
  pendingMine?: boolean
  month?: string
  search?: string
}
const path = (id: string) => '/photos/' + encodeURIComponent(id)
export const photoPeople = {
  get: (id: string, signal?: AbortSignal) =>
    http.get<PhotoPeopleDetail>(path(id) + '/people', { signal }).then((r) => r.data),
  add: (
    id: string,
    data: { x: number; y: number; userId?: number; name?: string },
    signal?: AbortSignal,
  ) => http.post<PhotoPeopleDetail>(path(id) + '/people', data, { signal }).then((r) => r.data),
  confirm: (id: string, tagId: number, signal?: AbortSignal) =>
    http
      .post<PhotoPeopleDetail>(path(id) + '/people/' + tagId + '/confirm', {}, { signal })
      .then((r) => r.data),
  remove: (id: string, tagId: number, signal?: AbortSignal) =>
    http.delete<PhotoPeopleDetail>(path(id) + '/people/' + tagId, { signal }).then((r) => r.data),
  story: (id: string, data: { story: string; revision: number }, signal?: AbortSignal) =>
    http.put<PhotoPeopleDetail>(path(id) + '/group-story', data, { signal }).then((r) => r.data),
  people: (circleId: number, signal?: AbortSignal) =>
    http
      .get<PhotoPerson[]>('/circles/' + circleId + '/photo-people', { signal })
      .then((r) => r.data),
  photos: (circleId: number, filters: PeoplePhotoFilters, cursor?: string, signal?: AbortSignal) =>
    http
      .get<CirclePhotoPage>('/circles/' + circleId + '/people-photos', {
        params: { ...filters, cursor },
        signal,
      })
      .then((r) => r.data),
}

export function peopleAccessLost(cause: unknown): boolean {
  return isAxiosError(cause) && [401, 403, 404].includes(cause.response?.status ?? 0)
}
export function personValue(person: PhotoPerson): string {
  return person.userId ? 'user:' + person.userId : 'name:' + person.name
}

export interface PhotoBounds {
  left: number
  top: number
  width: number
  height: number
}
export function containedPhoto(bounds: PhotoBounds, width: number, height: number): PhotoBounds {
  if (width <= 0 || height <= 0 || bounds.width <= 0 || bounds.height <= 0)
    return { left: 0, top: 0, width: 0, height: 0 }
  const scale = Math.min(bounds.width / width, bounds.height / height)
  const w = width * scale,
    h = height * scale
  return {
    left: bounds.left + (bounds.width - w) / 2,
    top: bounds.top + (bounds.height - h) / 2,
    width: w,
    height: h,
  }
}
export function photoPoint(
  clientX: number,
  clientY: number,
  bounds: PhotoBounds,
): { x: number; y: number } | undefined {
  if (
    bounds.width <= 0 ||
    bounds.height <= 0 ||
    clientX < bounds.left ||
    clientY < bounds.top ||
    clientX > bounds.left + bounds.width ||
    clientY > bounds.top + bounds.height
  )
    return
  return {
    x: Math.round(((clientX - bounds.left) / bounds.width) * 10000),
    y: Math.round(((clientY - bounds.top) / bounds.height) * 10000),
  }
}
