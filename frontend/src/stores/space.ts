import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { api, errorMessage } from '../lib/api'
import type {
  Circle,
  Draft,
  Notification,
  PhotoRef,
  Post,
  PostKind,
  ReportTargetType,
} from '../types'

export const useSpaceStore = defineStore('space', () => {
  const circles = ref<Circle[]>([])
  const archivedCircles = ref<Circle[]>([])
  const notifications = ref<Notification[]>([])
  const loading = ref(false)
  const loadError = ref('')
  const loaded = ref(false)
  const refreshKey = ref(0)
  const search = ref('')
  const composer = ref(false)
  const composerKind = ref<PostKind>('NOTE')
  const composerCircle = ref<number | 'self'>()
  const composerMode = ref<'new' | 'edit' | 'draft'>('new')
  const composerSource = ref<Post | Draft>()
  const createCircleOpen = ref(false)
  const postId = ref<number>()
  const publicationPostId = ref<number>()
  const photoViewer = ref<{ items: PhotoRef[]; index: number }>()
  const safetyReport = ref<
    { targetType: ReportTargetType; targetId: number } | { publicToken: string }
  >()
  const toast = ref<{ id: number; text: string; error: boolean }>()
  const unread = computed(() => notifications.value.filter((n) => !n.read).length)
  let timer: ReturnType<typeof setTimeout> | undefined
  let requestVersion = 0
  function message(text: string, error = false) {
    clearTimeout(timer)
    const feedback =
      !error && loadError.value ? text + '（列表暂时未能刷新，请使用重新加载。）' : text
    toast.value = { id: Date.now(), text: feedback, error: error || Boolean(loadError.value) }
    timer = setTimeout(() => {
      toast.value = undefined
    }, 4200)
  }
  function openComposer(kind: PostKind = 'NOTE', circle?: number | 'self') {
    composerMode.value = 'new'
    composerSource.value = undefined
    composerKind.value = kind
    composerCircle.value = circle
    composer.value = true
  }
  function editPost(post: Post) {
    composerMode.value = 'edit'
    composerSource.value = post
    postId.value = undefined
    composer.value = true
  }
  function openDraft(draft: Draft) {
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
    loading.value = true
    loadError.value = ''
    try {
      const [cs, ns, archived] = await Promise.all([
        api.circles(),
        api.notifications(),
        api.archivedCircles(),
      ])
      if (version !== requestVersion) return
      circles.value = cs
      archivedCircles.value = archived
      notifications.value = ns
      loaded.value = true
    } catch (error) {
      if (version === requestVersion) loadError.value = errorMessage(error)
      throw error
    } finally {
      if (version === requestVersion) loading.value = false
    }
  }
  async function changed() {
    refreshKey.value++
    // 写操作已完成：刷新失败只说明页面更新失败，不能让用户误以为发布失败而重复提交。
    try {
      await load()
    } catch {
      message('操作已完成，但列表暂时未能刷新，请稍后重新加载。', true)
    }
  }
  function reset() {
    requestVersion++
    circles.value = []
    archivedCircles.value = []
    notifications.value = []
    loading.value = false
    loadError.value = ''
    loaded.value = false
    clearTimeout(timer)
    toast.value = undefined
    search.value = ''
    composer.value = false
    composerSource.value = undefined
    composerMode.value = 'new'
    createCircleOpen.value = false
    postId.value = undefined
    publicationPostId.value = undefined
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
    loaded,
    unread,
    refreshKey,
    search,
    composer,
    composerKind,
    composerCircle,
    composerMode,
    composerSource,
    createCircleOpen,
    postId,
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
