import { isAxiosError } from 'axios'
import { onScopeDispose, ref, shallowReactive, watch } from 'vue'
import { errorMessage } from '../lib/api'
import {
  adminDashboard,
  type AdminOverview,
  type AdminAudit,
  type AdminPublication,
} from '../lib/admin-dashboard'
import type { OperationFault, OperationPage, OperationsOverview } from '../lib/site-operations'

interface Resource<T> {
  data: T | null
  loading: boolean
  error: string
}
interface Page<T> {
  items: T[]
  nextCursor: number | null
  loading: boolean
  error: string
  filter: string
  retryMore: boolean
  loaded: boolean
}
const resource = <T>() => shallowReactive<Resource<T>>({ data: null, loading: false, error: '' })
function dashboardError(cause: unknown) {
  if (isAxiosError(cause) && cause.response?.status === 404)
    return '当前服务尚未提供此项管理统计，请更新管理服务后重试。'
  return errorMessage(cause)
}
const page = <T>() =>
  shallowReactive<Page<T>>({
    items: [],
    nextCursor: null,
    loading: false,
    error: '',
    filter: '',
    retryMore: false,
    loaded: false,
  })

export function useAdminDashboard(owner: () => number | null | undefined) {
  const overview = resource<AdminOverview>(),
    storage = resource<OperationsOverview['storage']>()
  const errors = page<OperationFault>(),
    publications = page<AdminPublication>(),
    audits = page<AdminAudit>()
  const denied = ref(false)
  const versions = new WeakMap<object, number>()
  let epoch = 0,
    disposed = false
  function clear() {
    epoch++
    for (const state of [overview, storage])
      Object.assign(state, { data: null, loading: false, error: '' })
    for (const state of [errors, publications, audits])
      Object.assign(state, {
        items: [],
        nextCursor: null,
        loading: false,
        error: '',
        retryMore: false,
        loaded: false,
      })
  }
  function start(state: object) {
    const version = (versions.get(state) ?? 0) + 1
    versions.set(state, version)
    const currentEpoch = epoch
    return () =>
      !disposed && !denied.value && epoch === currentEpoch && versions.get(state) === version
  }
  function failed(cause: unknown) {
    if (isAxiosError(cause) && [401, 403].includes(cause.response?.status ?? 0)) {
      clear()
      denied.value = true
      return true
    }
    return false
  }
  async function loadResource<T>(state: Resource<T>, fetcher: () => Promise<T>) {
    if (disposed || denied.value || !owner()) return
    const current = start(state)
    state.loading = true
    state.error = ''
    try {
      const result = await fetcher()
      if (current()) state.data = result
    } catch (cause) {
      if (current() && !failed(cause)) state.error = dashboardError(cause)
    } finally {
      if (current()) state.loading = false
    }
  }
  async function loadPage<T extends { id: number }>(
    state: Page<T>,
    fetcher: (cursor?: number, filter?: string) => Promise<OperationPage<T>>,
    more = false,
  ) {
    if (disposed || denied.value || !owner() || (more && (state.loading || !state.nextCursor)))
      return
    const current = start(state),
      cursor = more ? (state.nextCursor ?? undefined) : undefined
    state.loading = true
    state.error = ''
    state.retryMore = more
    try {
      const result = await fetcher(cursor, state.filter)
      if (!current()) return
      if (
        result.nextCursor != null &&
        (result.nextCursor <= 0 || (cursor !== undefined && result.nextCursor >= cursor))
      )
        throw new Error('分页位置无效，请刷新列表。')
      state.items = [
        ...new Map(
          (more ? [...state.items, ...result.items] : result.items).map((item) => [item.id, item]),
        ).values(),
      ]
      state.nextCursor = result.nextCursor ?? null
      state.retryMore = false
      state.loaded = true
    } catch (cause) {
      if (current() && !failed(cause)) state.error = dashboardError(cause)
    } finally {
      if (current()) state.loading = false
    }
  }
  const loadOverview = () => loadResource(overview, adminDashboard.overview)
  const loadStorage = () => loadResource(storage, adminDashboard.storage)
  const loadErrors = (more = false) => loadPage(errors, adminDashboard.errors, more)
  const loadPublications = (more = false) =>
    loadPage(publications, adminDashboard.publications, more)
  const loadAudits = (more = false) => loadPage(audits, adminDashboard.audits, more)
  const refresh = () =>
    Promise.allSettled([
      loadOverview(),
      loadStorage(),
      loadErrors(),
      loadPublications(),
      loadAudits(),
    ])
  for (const [state, load] of [
    [errors, loadErrors],
    [publications, loadPublications],
    [audits, loadAudits],
  ] as const) {
    watch(
      () => state.filter,
      () => {
        Object.assign(state, { items: [], nextCursor: null, loaded: false })
        void load()
      },
    )
  }
  watch(
    owner,
    () => {
      clear()
      denied.value = false
      if (owner()) void refresh()
    },
    { immediate: true, flush: 'sync' },
  )
  onScopeDispose(() => {
    disposed = true
    clear()
  })
  return {
    overview,
    storage,
    errors,
    publications,
    audits,
    denied,
    refresh,
    loadOverview,
    loadStorage,
    loadErrors,
    loadPublications,
    loadAudits,
  }
}
