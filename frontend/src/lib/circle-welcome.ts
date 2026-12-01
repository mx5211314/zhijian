import { isAxiosError } from 'axios'
import { http } from './api'
import type { User } from '../types'

export interface WelcomeFeature {
  postId: number
  title: string
  excerpt: string
  note: string
  available: boolean
}
export interface IntroductionCard {
  id: number
  user: User
  name: string
  relationship: string
  about: string
  interests: string
  revision: number
  updatedAt: string
}
export interface WelcomePage {
  circleId: number
  circleName: string
  circleDescription: string
  status: 'ACTIVE' | 'ARCHIVED'
  canManage: boolean
  title: string
  introduction: string
  relationships: string
  conventions: string
  revision: number
  featured: WelcomeFeature[]
  myIntroduction?: IntroductionCard | null
  introductionRevision: number
}
export interface WelcomeInput {
  title: string
  introduction: string
  relationships: string
  conventions: string
  featured: { postId: number; note: string }[]
  revision: number
}
export interface IntroductionInput {
  name: string
  relationship: string
  about: string
  interests: string
  consent: boolean
  revision: number
}
export interface WelcomeList<T> {
  items: T[]
  nextCursor?: number | null
}
export interface MyIntroduction {
  card?: IntroductionCard | null
  revision: number
}
const path = (circleId: number) => `/circles/${circleId}/welcome`
export const circleWelcome = {
  get: (circleId: number, signal?: AbortSignal) =>
    http.get<WelcomePage>(path(circleId), { signal }).then(r => r.data),
  save: (circleId: number, input: WelcomeInput) =>
    http.put<WelcomePage>(path(circleId), input).then(r => r.data),
  candidates: (circleId: number, search: string, cursor?: number, signal?: AbortSignal) =>
    http.get<WelcomeList<WelcomeFeature>>(path(circleId) + '/candidates', { params: { search, cursor }, signal }).then(r => r.data),
  introductions: (circleId: number, cursor?: number, signal?: AbortSignal) =>
    http.get<WelcomeList<IntroductionCard>>(path(circleId) + '/introductions', { params: { cursor }, signal }).then(r => r.data),
  introduce: (circleId: number, input: IntroductionInput) =>
    http.put<MyIntroduction>(path(circleId) + '/introductions/mine', input).then(r => r.data),
  withdraw: (circleId: number, revision: number) =>
    http.delete<MyIntroduction>(path(circleId) + '/introductions/mine', { params: { revision } }).then(r => r.data),
}
export function welcomeAccessLost(cause: unknown) {
  return isAxiosError(cause) && [401, 403, 404].includes(cause.response?.status ?? 0)
}
export function welcomeConflict(cause: unknown) {
  return isAxiosError(cause) && cause.response?.status === 409
}
