import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'
import { afterListPaint } from '../lib/list-loading'
import { browsingMemoryOwner, forgetStoryOrigin, readBrowsingEntry, storyOriginDate, writeBrowsingEntry } from '../lib/browsing-memory'
import type { PostDetail } from '../types'

interface StoryState {
  postId?: number
  postTarget?: { postId: number; type: string }
  photoViewer?: unknown
}
export function useStoryReadingMemory(
  space: StoryState, detail: Ref<PostDetail | undefined>, container: Ref<HTMLElement | undefined>,
  permitted: () => boolean,
  expandedThreads?: Ref<Set<number>>,
) {
  const sourceDate = ref<string>()
  const expandedTexts = ref(new Set<string>())
  const owner = browsingMemoryOwner()
  const canRemember = () => permitted() && !!owner && owner === browsingMemoryOwner()
  const originLabel = computed(() => sourceDate.value ? '来自那年今天 · ' + sourceDate.value : '')
  let activeId: number | undefined, version = 0, explicit = false, restored = false, restoring = false
  function save() {
    if (!canRemember() || restoring || !activeId || !container.value || detail.value?.post.id !== activeId) return
    writeBrowsingEntry('story:' + activeId, { state: { expandedTexts: [...expandedTexts.value].slice(0, 300), expandedThreads: [...(expandedThreads?.value ?? [])].slice(0, 300) }, count: 0, position: { top: container.value.scrollTop } })
    writeBrowsingEntry('recent-story', { state: { postId: activeId }, count: 0, position: { top: container.value.scrollTop } })
  }
  function rememberExpandedText(id: string, expanded: boolean) {
    const next = new Set(expandedTexts.value)
    if (expanded) next.add(id)
    else next.delete(id)
    expandedTexts.value = next
  }
  watch([expandedTexts, () => expandedThreads?.value], save, { flush: 'post' })
  const stop = watch(container, (element, previous) => {
    previous?.removeEventListener('scroll', save)
    element?.addEventListener('scroll', save, { passive: true })
  }, { flush: 'post' })
  watch(() => space.postId, (id, previous) => {
    version++
    save()
    if (previous && previous !== id) {
      forgetStoryOrigin(previous)
      if (space.postTarget?.postId === previous && space.postTarget.type === 'PHOTO') space.postTarget = undefined
    }
    activeId = id
    restored = false
    restoring = false
    expandedTexts.value = new Set()
    explicit = !!space.postTarget && space.postTarget.postId === id
    sourceDate.value = id ? storyOriginDate(id) : undefined
  }, { immediate: true, flush: 'sync' })
  watch(() => space.postTarget, target => {
    if (target && target.postId === activeId) { explicit = true; version++; restoring = false }
  }, { flush: 'sync' })
  watch(detail, async value => {
    if (!value || value.post.id !== activeId || !canRemember() || restored) return
    restored = true
    restoring = true
    const id = activeId, request = ++version
    const entry = explicit ? undefined : readBrowsingEntry('story:' + id)
    const availableTexts = new Set(['story-post-text', ...value.contributions.map(item => 'story-contribution-' + item.id + '-text'), ...value.comments.map(item => 'story-comment-' + item.id + '-text')])
    const availableThreads = new Set(value.comments.map(item => item.threadRootId).filter((item): item is number => item != null))
    expandedTexts.value = new Set(Array.isArray(entry?.state.expandedTexts) ? entry.state.expandedTexts.filter((item): item is string => typeof item === 'string' && availableTexts.has(item)).slice(0, 300) : [])
    if (expandedThreads && !explicit) expandedThreads.value = new Set(Array.isArray(entry?.state.expandedThreads) ? entry.state.expandedThreads.filter((item): item is number => typeof item === 'number' && availableThreads.has(item)).slice(0, 300) : [])
    const top = entry?.position.top ?? 0
    await nextTick()
    await afterListPaint()
    if (request !== version || space.postId !== id || !canRemember()) return
    if (!explicit && !space.photoViewer && container.value) container.value.scrollTop = top
    restoring = false
    save()
  })
  onMounted(() => { if (typeof window !== 'undefined') window.addEventListener('pagehide', save) })
  onBeforeUnmount(() => { version++; save(); stop(); container.value?.removeEventListener('scroll', save); if (typeof window !== 'undefined') window.removeEventListener('pagehide', save) })
  return { originLabel, expandedTexts, rememberExpandedText }
}
