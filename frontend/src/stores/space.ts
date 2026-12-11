import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { api, errorMessage } from '../lib/api'
import { accessLost, afterListPaint, mergePage } from '../lib/list-loading'
import { useFeedbackStore } from './feedback'
import type {
  Circle,
  Draft,
  Notification,
  PhotoRef,
  Post,
  PostKind,
  ReportTargetType,
  ActivityMemoryTemplate,
} from '../types'

export const useSpaceStore = defineStore('space', () => {
  const feedback = useFeedbackStore()
  const circles = ref<Circle[]>([])
  const archivedCircles = ref<Circle[]>([])
  const notifications = ref<Notification[]>([])
  const loading = ref(false)
  const loadError = ref('')
  const refreshNotice = ref(false), refreshingLists = ref(false)
  const circlesError = ref(''),
    responsesError = ref(''),
    archivedError = ref('')
  const loaded = ref(false)
  const responsesLoading = ref(false), responsesLoaded = ref(false)
  const responsesCursor = ref<number>()
  const archivedCursor = ref<string>(), archivedLoading = ref(false)
  const archivedRetryMore = ref(false)
  const unreadTotal = ref<number>()
  const refreshKey = ref(0)
  const postChange = ref<{ post: Post }>()
  const search = ref('')
  const composer = ref(false)
  const composerKind = ref<PostKind>('NOTE')
  const composerCircle = ref<number | 'self'>()
  const composerMode = ref<'new' | 'edit' | 'draft'>('new')
  const composerSource = ref<Post | Draft>()
  const composerPrefill = ref<ActivityMemoryTemplate>()
  const createCircleOpen = ref(false)
  const postId = ref<number>()
  const responseRead = ref<Notification>()
  const postTarget = ref<{ postId: number; type: 'POST' | 'COMMENT' | 'CONTRIBUTION' | 'PHOTO'; id?: number; photoId?: string; notificationId?: number; read?: boolean; notification?: Notification }>()
  function openNotification(item: Notification) {
    postTarget.value = {
      postId: item.postId,
      type: item.targetType ?? (item.kind === 'CONTRIBUTION' ? 'CONTRIBUTION' : 'COMMENT'),
      id: item.activityId ?? undefined,
      notificationId: item.id,
      read: item.read,
      notification: item,
    }
    postId.value = item.postId
  }
  const publicationPostId = ref<number>()
  const photoViewer = ref<{ items: PhotoRef[]; index: number }>()
  const safetyReport = ref<
    { targetType: ReportTargetType; targetId: number } | { publicToken: string }
  >()
  const toast = ref<{ id: number; text: string; error: boolean }>()
  const unread = computed(() => unreadTotal.value ?? notifications.value.filter((n) => !n.read).length)
  let timer: ReturnType<typeof setTimeout> | undefined
  let requestVersion = 0
  let loadController: AbortController | undefined
  let responseController: AbortController | undefined
  let archivedController: AbortController | undefined
  const locallyRead = new Set<number>()
  let responseReadVersion = 0

  function markResponsesRead(ids: number[]) {
    const selected = new Set(ids)
    const count = [...selected].filter((id) => !locallyRead.has(id) && notifications.value.find((item) => item.id === id)?.read !== true).length
    const changed = ids.some((id) => !locallyRead.has(id))
    ids.forEach((id) => locallyRead.add(id))
    if (changed) responseReadVersion++
    notifications.value = notifications.value.map((item) => selected.has(item.id) ? { ...item, read: true } : item)
    if (unreadTotal.value !== undefined) unreadTotal.value = Math.max(0, unreadTotal.value - count)
  }

  function cancelResponses() {
    responseController?.abort()
    responsesLoading.value = false
  }

  function markResponseRead(item: Notification) {
    markResponsesRead([item.id])
    responseRead.value = { ...item, read: true }
  }

  async function loadResponses(more = false) {
    if (more && (responsesLoading.value || !responsesCursor.value)) return
    responseController?.abort()
    const controller = new AbortController()
    responseController = controller
    const readVersion = responseReadVersion
    responsesLoading.value = true
    responsesError.value = ''
    try {
    const page = api.notificationsPage
        ? await api.notificationsPage(more ? responsesCursor.value : undefined, controller.signal)
        : { items: await api.notifications(controller.signal), nextCursor: undefined, unreadCount: 0 }
      if (controller.signal.aborted) return
      const locallyReadOnPage = page.items.filter((item) => locallyRead.has(item.id) && !item.read).length
      const items = page.items.map((item) => locallyRead.has(item.id) ? { ...item, read: true } : item)
      notifications.value = more ? mergePage(notifications.value, items) : items
      responsesCursor.value = page.nextCursor ?? undefined
      // 服务端总数覆盖所有页；若读取操作与本次分页并发，只允许结果把已知未读数往下修正。
      const pageUnread = Math.max(0, page.unreadCount - locallyReadOnPage)
      unreadTotal.value = readVersion === responseReadVersion || unreadTotal.value === undefined
        ? pageUnread
        : Math.min(unreadTotal.value, pageUnread)
      responsesLoaded.value = true
    } catch (cause) {
      if (controller.signal.aborted) return
      if (accessLost(cause)) { notifications.value = []; responsesCursor.value = undefined; unreadTotal.value = 0 }
      responsesError.value = errorMessage(cause)
      throw cause
    } finally {
      if (!controller.signal.aborted) responsesLoading.value = false
    }
  }

  async function loadArchived(more = false) {
    if (more && (archivedLoading.value || !archivedCursor.value)) return
    archivedController?.abort()
    const controller = new AbortController()
    archivedController = controller
    archivedRetryMore.value = more
    archivedLoading.value = true
    archivedError.value = ''
    try {
      const page = api.archivedCirclesPage
        ? await api.archivedCirclesPage(more ? archivedCursor.value : undefined, controller.signal)
        : { items: await api.archivedCircles(controller.signal), nextCursor: undefined }
      if (controller.signal.aborted) return
      archivedCircles.value = more ? mergePage(archivedCircles.value, page.items) : page.items
      archivedCursor.value = page.nextCursor ?? undefined
    } catch (cause) {
      if (controller.signal.aborted) return
      if (accessLost(cause)) { archivedCircles.value = []; archivedCursor.value = undefined }
      archivedError.value = errorMessage(cause)
      throw cause
    } finally { if (!controller.signal.aborted) archivedLoading.value = false }
  }
  let toastSequence = 0
  const recentMessages = new Map<string, number>()
  function message(text: string, error = false) {
    const key = String(error) + ':' + text
    const now = Date.now()
    for (const [key, at] of recentMessages) if (now - at >= 4200) recentMessages.delete(key)
    if (recentMessages.has(key)) return
    recentMessages.set(key, now)
    clearTimeout(timer)
    toast.value = { id: ++toastSequence, text, error }
    timer = setTimeout(() => {
      toast.value = undefined
    }, 4200)
  }
  function openComposer(
    kind: PostKind = 'NOTE',
    circle?: number | 'self',
    prefill?: ActivityMemoryTemplate,
  ) {
    composerMode.value = 'new'
    composerSource.value = undefined
    composerPrefill.value = prefill
    composerKind.value = kind
    composerCircle.value = circle
    composer.value = true
  }
  function editPost(post: Post) {
    composerPrefill.value = undefined
    composerMode.value = 'edit'
    composerSource.value = post
    postId.value = undefined
    composer.value = true
  }
  function openDraft(draft: Draft) {
    composerPrefill.value = undefined
    composerMode.value = 'draft'
    composerSource.value = draft
    composer.value = true
  }
  function openPhotos(photos: readonly PhotoRef[], id: string) {
    const index = photos.findIndex((photo) => photo.id === id)
    if (index < 0) return
    // 大图只接收引用，打开后再向服务端验证并获取展示内容。
    photoViewer.value = { items: photos.map(({ id, postId }) => ({ id, postId })), index }
  }
  function openSafetyReport(targetType: ReportTargetType, targetId: number) {
    safetyReport.value = { targetType, targetId }
  }
  function openPublication(id: number) {
    postId.value = undefined
    publicationPostId.value = id
  }
  async function load() {
    const version = ++requestVersion
    loadController?.abort()
    const controller = new AbortController()
    loadController = controller
    loading.value = true
    loadError.value = ''
    circlesError.value = responsesError.value = archivedError.value = ''
    try {
      const cs = await Promise.allSettled([api.circles(controller.signal)]).then(([result]) => result!)
      if (version !== requestVersion) return
      if (cs.status === 'fulfilled') { circles.value = cs.value; loaded.value = true }
      else {
        circlesError.value = errorMessage(cs.reason)
        if (accessLost(cs.reason)) circles.value = []
      }
      // 主导航数据已可用，次要模块独立提交，互不等待。
      loading.value = false
      await afterListPaint(controller.signal)
      if (version !== requestVersion) return
      const [ns, archived] = await Promise.allSettled([loadResponses(), loadArchived()])
      if (version !== requestVersion) return
      if (ns.status === 'fulfilled' && responsesLoaded.value) loaded.value = true
      loadError.value = [circlesError.value, responsesError.value, archivedError.value]
        .filter(Boolean)
        .join('\n')
      const failed = [cs, ns, archived].find((result) => result.status === 'rejected')
      if (failed?.status === 'rejected') throw failed.reason
      refreshNotice.value = false
      feedback.clearOwner('space')
    } catch (error) {
      if (version === requestVersion) loadError.value = errorMessage(error)
      throw error
    } finally {
      if (version === requestVersion) loading.value = false
    }
  }
  async function changed(post?: Post) {
    const current = feedback.capture()
    // 详情互动只替换已加载记录，不能让列表回到第一页。
    if (post) postChange.value = { post }
    else refreshKey.value++
    // 写操作已完成：刷新失败只说明页面更新失败，不能让用户误以为发布失败而重复提交。
    try {
      await load()
    } catch {
      if (!current()) return
      refreshNotice.value = true
      if (!toast.value || toast.value.error) message('已保存成功。')
    }
  }
  async function retryChangedLists() {
    if (refreshingLists.value) return
    const current = feedback.capture()
    refreshingLists.value = true
    refreshKey.value++
    try {
      await load()
    } catch {
      if (current()) refreshNotice.value = true
    } finally {
      if (current()) refreshingLists.value = false
    }
  }
  function reset() {
    requestVersion++
    loadController?.abort()
    responseController?.abort()
    archivedController?.abort()
    responsesLoading.value = archivedLoading.value = responsesLoaded.value = false
    archivedRetryMore.value = false
    responsesCursor.value = archivedCursor.value = unreadTotal.value = undefined
    locallyRead.clear()
    responseReadVersion = 0
    circles.value = []
    archivedCircles.value = []
    notifications.value = []
    loading.value = false
    loadError.value = ''
    refreshNotice.value = refreshingLists.value = false
    circlesError.value = responsesError.value = archivedError.value = ''
    loaded.value = false
    clearTimeout(timer)
    toast.value = undefined
    recentMessages.clear()
    feedback.reset()
    search.value = ''
    composer.value = false
    composerSource.value = undefined
    composerPrefill.value = undefined
    composerMode.value = 'new'
    createCircleOpen.value = false
    postId.value = undefined
    publicationPostId.value = undefined
    postTarget.value = undefined
    responseRead.value = undefined
    postChange.value = undefined
    photoViewer.value = undefined
    safetyReport.value = undefined
    refreshKey.value++
  }
  return {
    circles,
    archivedCircles,
    notifications,
    loading,
    loadError,
    refreshNotice,
    refreshingLists,
    retryChangedLists,
    circlesError,
    responsesError,
    archivedError,
    loaded,
    responsesLoaded,
    responsesLoading,
    responsesCursor,
    archivedCursor,
    archivedLoading,
    archivedRetryMore,
    loadResponses,
    loadArchived,
    cancelResponses,
    markResponsesRead,
    markResponseRead,
    responseRead,
    unread,
    refreshKey,
    postChange,
    search,
    composer,
    composerKind,
    composerCircle,
    composerMode,
    composerSource,
    composerPrefill,
    createCircleOpen,
    postId,
    postTarget,
    openNotification,
    publicationPostId,
    photoViewer,
    safetyReport,
    toast,
    message,
    openComposer,
    editPost,
    openDraft,
    openPhotos,
    openSafetyReport,
    openPublication,
    load,
    changed,
    reset,
  }
})
