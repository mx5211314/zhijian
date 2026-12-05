<script setup lang="ts">
import PullToRefresh from '../components/PullToRefresh.vue'
import { useOperationFeedback } from '../composables/use-operation-feedback'
const reportFailure = useOperationFeedback()
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Copy,
  LoaderCircle,
  LockKeyhole,
  Plus,
  Trash2,
  UserPlus,
  Users,
} from '@lucide/vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { useSpaceStore } from '../stores/space'
import { useConfirmationStore } from '../stores/confirmation'
import { api, errorMessage } from '../lib/api'
import { accessLost, afterListPaint, mergePage } from '../lib/list-loading'
import ListContinuation from '../components/ListContinuation.vue'
import { fullDate } from '../lib/format'
import { joinStatus } from '../lib/join-request'
import { circleCoverUrl, circleThemeStyle } from '../lib/circle-appearance'
import { copyText } from '../lib/clipboard'
import { useInviteStatus } from '../composables/use-invite-status'
import { useBrowsingMemory } from '../composables/use-browsing-memory'
import { useDetailsMenu } from '../composables/use-details-menu'
import type { Circle, Invite, InviteSummary, Member, Post } from '../types'
import PostCard from '../components/PostCard.vue'
import RecordSort from '../components/RecordSort.vue'
import { restoredRecordSort, type RecordSort as RecordSortMode } from '../lib/record-sorting'
import ResponsiveImage from '../components/ResponsiveImage.vue'
import { lazyFeature } from '../lib/lazy-feature'
const CircleAlbum = lazyFeature(() => import('../components/CircleAlbum.vue'))
const CircleActivities = lazyFeature(() => import('../components/CircleActivities.vue'))
const CircleChecklists = lazyFeature(() => import('../components/CircleChecklists.vue'))
const CircleLedgers = lazyFeature(() => import('../components/CircleLedgers.vue'))
const CirclePolls = lazyFeature(() => import('../components/CirclePolls.vue'))
import CirclePins from '../components/CirclePins.vue'
import CircleHomeAttention from '../components/CircleHomeAttention.vue'
import CircleWeeklyQuestion from '../components/CircleWeeklyQuestion.vue'
const CircleAnniversaries = lazyFeature(() => import('../components/CircleAnniversaries.vue'))
const CircleFootprints = lazyFeature(() => import('../components/CircleFootprints.vue'))
const CircleFiles = lazyFeature(() => import('../components/CircleFiles.vue'))
const CircleSharedItems = lazyFeature(() => import('../components/CircleSharedItems.vue'))
const MoodJournalView = lazyFeature(() => import('./MoodJournalView.vue'))
import EmptyState from '../components/EmptyState.vue'
import Avatar from '../components/Avatar.vue'
import BaseModal from '../components/BaseModal.vue'
import CopyGuidance from '../components/CopyGuidance.vue'
import MemberActionReasonModal from '../components/MemberActionReasonModal.vue'
import EditCircleModal from '../components/EditCircleModal.vue'
import { circleOrganization, archiveImpactMessage } from '../lib/circle-organization'
const route = useRoute(),
  router = useRouter(),
  auth = useAuthStore(),
  space = useSpaceStore()
const confirmation = useConfirmationStore()
const managerMenu = useDetailsMenu()
const toolsMenu = useDetailsMenu()
const circle = ref<Circle>(),
  posts = ref<Post[]>([]),
  members = ref<Member[]>([]),
  loading = ref(false),
  error = ref(''),
  cursor = ref<number>()
const recordSort = ref<RecordSortMode>('newest')
const participatedOnly = ref(false)
const sortCursor = ref<string>()
const circleTabs = ['all', 'memories', 'photos', 'activities', 'anniversaries', 'polls', 'checklists', 'ledgers', 'footprints', 'files', 'items', 'mood-journals'] as const
watch(() => space.postChange, change => {
  if (change) update(change.post)
})
type CircleTab = (typeof circleTabs)[number]
// 页签以地址为准，从工具菜单进入后刷新也保留当前内容。
const tab = computed<CircleTab>({
  get() {
    const value = route.query.tab
    return typeof value === 'string' && circleTabs.includes(value as CircleTab)
      ? value as CircleTab
      : 'all'
  },
  set(value) {
    void router.replace({ query: { ...route.query, tab: value === 'all' ? undefined : value } })
  },
})
const inviteOpen = ref(false),
  memberOpen = ref(false),
  editOpen = ref(false),
  busy = ref(false),
  invite = ref<Invite>(),
  inviteError = ref(''),
  manualCopy = ref(false),
  copied = ref(false)
const membersModal = ref<InstanceType<typeof BaseModal>>()
const memberActionReasonOpen = ref(false), memberActionReason = ref('')
let resolveMemberActionReason: ((reason: string | null) => void) | undefined
function askMemberActionReason() {
  memberActionReason.value = ''
  memberActionReasonOpen.value = true
  return new Promise<string | null>((resolve) => { resolveMemberActionReason = resolve })
}
function submitMemberActionReason(reason: string) {
  memberActionReasonOpen.value = false
  const resolve = resolveMemberActionReason
  resolveMemberActionReason = undefined
  resolve?.(reason)
}
function cancelMemberActionReason() {
  memberActionReasonOpen.value = false
  const resolve = resolveMemberActionReason
  resolveMemberActionReason = undefined
  resolve?.(null)
}
const pendingMemberRequests = ref<import('../types').JoinRequest[]>([])
const memberCategory = ref<'ADMIN' | 'MEMBER' | 'PENDING'>('ADMIN')
const administratorMembers = computed(() => members.value.filter((member) => member.role === 'OWNER' || member.role === 'ADMIN'))
const ordinaryMembers = computed(() => members.value.filter((member) => member.role === 'MEMBER'))
const visibleMemberList = computed(() => !isManager.value ? members.value : memberCategory.value === 'ADMIN' ? administratorMembers.value : ordinaryMembers.value)
const pendingMemberCount = ref(0), pendingMemberNextCursor = ref<number | null>(null)
const invitationsModal = ref<InstanceType<typeof BaseModal>>()
const inviteInput = ref<HTMLInputElement>()
const id = computed(() => Number(route.params.id)),
  owner = computed(() => circle.value?.myRole === 'OWNER')
const inviteUrl = computed(() =>
  invite.value ? window.location.origin + '/invite/' + invite.value.token : '',
)
const isManager = computed(() => owner.value || circle.value?.myRole === 'ADMIN')
watch([inviteUrl, inviteOpen], () => { manualCopy.value = false })
const descriptionExpanded = ref(false)
const descriptionCharacters = computed(() => Array.from(circle.value?.description.trim() ?? ''))
const hasLongDescription = computed(() => descriptionCharacters.value.length > 80)
const visibleDescription = computed(() => hasLongDescription.value && !descriptionExpanded.value
  ? descriptionCharacters.value.slice(0, 80).join('') + '…'
  : circle.value?.description ?? '')
watch(id, () => { descriptionExpanded.value = false })
const circleToolTabs = ['memories', 'checklists', 'ledgers', 'polls', 'anniversaries', 'footprints', 'files', 'items', 'mood-journals'] as const
const circleToolLabel = computed(() => ({
  memories: '共同回忆', checklists: '共同清单', ledgers: '账本', polls: '圈内投票',
  anniversaries: '纪念日', footprints: '足迹地图', files: '文件资料', items: '共享物品', 'mood-journals': '心情手记',
}[tab.value as (typeof circleToolTabs)[number]] ?? '') )
const copying = ref(false)
const {
  state: inviteState,
  usedByName,
  error: inviteCheckError,
  refresh: checkInvite,
} = useInviteStatus(invite, id, inviteOpen, () => {
  copied.value = false
  void space.changed()
})
const editingAnnouncement = ref(false),
  announcementText = ref(''),
  announcementBusy = ref(false)
watch(
  () => circle.value?.announcement,
  (value) => {
    if (!editingAnnouncement.value) announcementText.value = value ?? ''
  },
  { immediate: true },
)
async function saveAnnouncement() {
  const report = reportFailure.capture()
  if (announcementBusy.value) return false
  announcementBusy.value = true
  try {
    circle.value = await api.circleAnnouncement(id.value, announcementText.value)
    editingAnnouncement.value = false
    space.message('圈内公告已更新')
    reportFailure.clear('重试保存圈内公告')
  } catch (e) {
    report(e, saveAnnouncement, '重试保存圈内公告')
  } finally {
    announcementBusy.value = false
  }
}
const inviteRows = ref<InviteSummary[]>([]),
  showInviteRecords = ref(false),
  inviteLoading = ref(false)
async function loadInvites() {
  showInviteRecords.value = true
  await refreshInvites()
}
let inviteRequest = 0
async function refreshInvites() {
  const report = reportFailure.capture(invitationsModal.value?.feedbackSurface)
  const request = ++inviteRequest
  inviteLoading.value = true
  try {
    const rows = await api.invitations(id.value)
    if (request === inviteRequest) { inviteRows.value = rows; reportFailure.clear('重试加载邀请记录') }
  } catch (e) {
    if (request === inviteRequest) report(e, refreshInvites, '重试加载邀请记录')
  } finally {
    if (request === inviteRequest) inviteLoading.value = false
  }
}
function inviteStatus(item: InviteSummary) {
  if (item.requestStatus)
    return (item.usedByName ? item.usedByName + ' · ' : '') + joinStatus[item.requestStatus]
  if (item.useCount >= 1) return item.usedByName ? '已由 ' + item.usedByName + ' 使用' : '已使用'
  if (item.revoked) return '已撤销'
  if (new Date(item.expiresAt).getTime() <= Date.now()) return '已过期'
  return fullDate(item.expiresAt) + '到期'
}
async function revokeRow(inviteId: number) {
  const report = reportFailure.capture(invitationsModal.value?.feedbackSurface)
  const circleId = id.value
  try {
    await api.revokeInvite(circleId, inviteId)
    if (circleId !== id.value) return
    if (invite.value?.id === inviteId) invite.value = undefined
    inviteRows.value = inviteRows.value.map((row) =>
      row.id === inviteId
        ? {
            ...row,
            revoked: true,
            requestStatus: row.requestStatus === 'PENDING' ? 'CANCELLED' : row.requestStatus,
          }
        : row,
    )
    space.message('邀请已撤销')
    reportFailure.clear('重试撤销邀请')
    await refreshInvites()
    await space.changed()
  } catch (e) {
    report(e, () => revokeRow(inviteId), '重试撤销邀请')
  }
}
// 切换圈子时，丢弃旧请求的结果，避免短暂显示前一个圈子的记录。
let serial = 0
let controller: AbortController | undefined
const pinsReady = ref(false)
const homeRefreshKey = ref(0)
async function refreshHome() {
  homeRefreshKey.value++
  await load()
}
function homeAccessLost() {
  serial++
  controller?.abort()
  circle.value = undefined
  posts.value = []
  cursor.value = undefined
  sortCursor.value = undefined
  loading.value = false
  error.value = '圈子访问权限已变化，请重新加载圈子。'
}
let pendingChanges: Map<number, Post | null> | undefined
useBrowsingMemory({
  key: () => 'circle:' + id.value + ':' + tab.value,
  state: () => ({ recordSort: recordSort.value, participated: participatedOnly.value }),
  apply: state => {
    const legacyParticipated = state.recordSort === 'participated'
    recordSort.value = legacyParticipated ? 'newest' : restoredRecordSort(state.recordSort)
    participatedOnly.value = legacyParticipated || state.participated === true
  },
  count: () => tab.value === 'all' || tab.value === 'memories' ? posts.value.length : 0,
  hasMore: () => (tab.value === 'all' || tab.value === 'memories') && (!!cursor.value || !!sortCursor.value),
  loading: () => loading.value || tab.value === 'photos', error: () => error.value, loadMore: () => load(true),
})
async function load(more = false) {
  if (more && (loading.value || (!cursor.value && !sortCursor.value))) return
  const request = ++serial
  controller?.abort()
  const active = new AbortController()
  controller = active
  const changes = new Map<number, Post | null>()
  pendingChanges = changes
  const circleId = id.value
  const currentTab = tab.value
  if (!more) {
    cursor.value = undefined
    sortCursor.value = undefined
  }
  loading.value = true
  error.value = ''
  try {
    const detail = more && circle.value
      ? Promise.resolve(circle.value)
      : api.circle(circleId, active.signal).then((c) => {
          if (request === serial && !active.signal.aborted) circle.value = c
          return c
        })
    const records = currentTab !== 'all' && currentTab !== 'memories'
        ? Promise.resolve(undefined)
        : api.feed({
            circleId,
            kind: currentTab === 'memories' ? 'MEMORY' : undefined,
            cursor: more ? cursor.value : undefined,
            sort: participatedOnly.value ? 'participated' : recordSort.value,
            sortCursor: more ? sortCursor.value : undefined,
          }, active.signal).then((result) => {
      if (request === serial && !active.signal.aborted) {
        const merged = new Map((more ? mergePage(posts.value, result.items) : result.items).map((post) => [post.id, post]))
        for (const [postId, post] of changes) {
          if (!merged.has(postId)) continue
          if (post) merged.set(postId, post)
          else merged.delete(postId)
        }
        posts.value = [...merged.values()]
        cursor.value = result.nextCursor
        sortCursor.value = result.nextSortCursor ?? undefined
      }
      return result
    })
    const results = await Promise.allSettled([detail, records])
    if (request === serial && !active.signal.aborted) {
      const failed = results.find((item) => item.status === 'rejected')
      if (failed?.status === 'rejected') throw failed.reason
      await afterListPaint(active.signal)
      if (request === serial && !active.signal.aborted) pinsReady.value = true
    }
  } catch (e) {
    if (request === serial && !active.signal.aborted) {
      error.value = errorMessage(e)
      if (accessLost(e)) { circle.value = undefined; posts.value = []; cursor.value = undefined; sortCursor.value = undefined }
    }
  } finally {
    if (request === serial) { loading.value = false; pendingChanges = undefined }
  }
}
watch(
  [id, () => space.refreshKey, tab, recordSort, participatedOnly],
  () => {
    void load()
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  if (memberActionReasonOpen.value) cancelMemberActionReason()
  serial++
  controller?.abort()
})
watch(id, () => {
  circle.value = undefined
  pinsReady.value = false
  posts.value = []
  members.value = []
  invite.value = undefined
  inviteOpen.value = false
  memberOpen.value = false
  if (memberActionReasonOpen.value) cancelMemberActionReason()
  editOpen.value = false
  editingAnnouncement.value = false
  inviteRequest++
  showInviteRecords.value = false
  inviteRows.value = []
})
async function openInvite() {
  if (busy.value) return
  inviteOpen.value = true
  inviteError.value = ''
  copied.value = false
  if (invite.value) {
    await checkInvite()
    return
  }
  await createInvite()
}
async function createInvite() {
  if (busy.value) return
  inviteError.value = ''
  copied.value = false
  invite.value = undefined
  const circleId = id.value
  busy.value = true
  try {
    const result = await api.invite(circleId)
    if (circleId === id.value) invite.value = result
  } catch (e) {
    inviteError.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
async function copy() {
  if (busy.value || copying.value) return
  copying.value = true
  copied.value = false
  inviteError.value = ''
  manualCopy.value = false
  try {
    await checkInvite()
    if (inviteState.value !== 'available' || !invite.value) return
    if (await copyText(inviteUrl.value)) {
      inviteError.value = ''
      copied.value = true
      return
    }
    inviteInput.value?.focus()
    inviteInput.value?.select()
    manualCopy.value = true
  } catch {
    inviteInput.value?.focus()
    inviteInput.value?.select()
    manualCopy.value = true
  } finally {
    copying.value = false
  }
}
async function revoke() {
  if (!invite.value) return
  busy.value = true
  try {
    await api.revokeInvite(id.value, invite.value.id)
    invite.value = undefined
    inviteOpen.value = false
    space.message('这条邀请链接已撤销')
  } catch (e) {
    inviteError.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
async function openMembers() {
  const target = id.value
  memberOpen.value = true
  pendingMemberRequests.value = []
  memberCategory.value = 'ADMIN'
  const report = reportFailure.capture(membersModal.value?.feedbackSurface)
  try {
    if (isManager.value) {
      const result = await api.memberManagement(target)
      if (target !== id.value) return
      members.value = result.members
      pendingMemberRequests.value = result.pendingRequests
      pendingMemberCount.value = result.pendingCount
      pendingMemberNextCursor.value = result.pendingNextCursor ?? null
    } else {
      const result = await api.members(target)
      if (target !== id.value) return
      members.value = result
      pendingMemberCount.value = 0
      pendingMemberNextCursor.value = null
    }
    reportFailure.clear('重试加载成员')
    reportFailure.clear('操作已完成，重试刷新成员')
  } catch (e) {
    report(e, openMembers, '重试加载成员')
  }
}
async function refreshMembersAfterWrite() {
  const report = reportFailure.capture(membersModal.value?.feedbackSurface)
  try {
    if (isManager.value) {
      const result = await api.memberManagement(id.value)
      members.value = result.members
      pendingMemberRequests.value = result.pendingRequests
      pendingMemberCount.value = result.pendingCount
      pendingMemberNextCursor.value = result.pendingNextCursor ?? null
    } else {
      members.value = await api.members(id.value)
      pendingMemberRequests.value = []
      pendingMemberCount.value = 0
      pendingMemberNextCursor.value = null
    }
  } catch (cause) {
    report(cause, openMembers, '操作已完成，重试刷新成员')
  }
}
function inviteFromMembers() {
  memberOpen.value = false
  void openInvite()
}
async function remove(member: Member) {
  const report = reportFailure.capture(membersModal.value?.feedbackSurface)
  if (busy.value) return false
  const circleId = id.value
  const memberId = member.user.id
  const reason = await askMemberActionReason()
  if (!reason || busy.value || id.value !== circleId) return false
  if (
    !(await confirmation.ask({
      title: '移出「' + member.user.displayName + '」？',
      message: '移出后，对方会立即失去此圈子的记录、照片、文件、活动、成员名单及历史通知访问权；其个人账号和自己创建的记录不会被删除。操作原因：' + reason,
      confirmLabel: '移出圈子',
      tone: 'danger',
    }))
  )
    return false
  if (busy.value || id.value !== circleId) return false
  busy.value = true
  try {
    await api.removeMember(circleId, memberId, reason)
    await refreshMembersAfterWrite()
    await space.changed()
    space.message('成员已移出圈子')
    reportFailure.clear('重试移出成员')
  } catch (e) {
    report(e, () => remove(member), '重试移出成员')
  } finally {
    busy.value = false
  }
}
async function setRole(member: Member) {
  const report = reportFailure.capture(membersModal.value?.feedbackSurface)
  if (busy.value || !owner.value || member.role === 'OWNER') return false
  const circleId = id.value
  const memberId = member.user.id
  const role = member.role === 'ADMIN' ? 'MEMBER' : 'ADMIN'
  const reason = await askMemberActionReason()
  if (!reason || busy.value || !owner.value || id.value !== circleId) return false
  if (
    !(await confirmation.ask({
      title: role === 'ADMIN' ? '任命管理员？' : '取消管理员权限？',
      message:
        '「' +
        member.user.displayName +
        '」' +
        (role === 'ADMIN'
          ? '将可以协助管理圈子资料、内容和成员。'
          : '将恢复为普通成员，仍可浏览圈内内容。') + ' 操作原因：' + reason,
      confirmLabel: role === 'ADMIN' ? '任命管理员' : '取消管理员',
      tone: role === 'ADMIN' ? 'default' : 'danger',
    }))
  )
    return false
  if (busy.value || !owner.value || id.value !== circleId) return false
  busy.value = true
  try {
    await api.setMemberRole(circleId, memberId, role, reason)
    await refreshMembersAfterWrite()
    space.message(role === 'ADMIN' ? '已任命管理员' : '已取消管理员')
    reportFailure.clear('重试调整管理员')
  } catch (e) {
    report(e, () => setRole(member), '重试调整管理员')
  } finally {
    busy.value = false
  }
}
async function transfer(member: Member) {
  const report = reportFailure.capture(membersModal.value?.feedbackSurface)
  if (busy.value || !owner.value || member.role === 'OWNER') return false
  const circleId = id.value
  const memberId = member.user.id
  const reason = await askMemberActionReason()
  if (!reason || busy.value || !owner.value || id.value !== circleId) return false
  if (
    !(await confirmation.ask({
      title: '转让圈主？',
      message: '「' + member.user.displayName + '」会成为新的圈主，你将变成管理员。操作原因：' + reason,
      confirmLabel: '确认转让',
      tone: 'danger',
    }))
  )
    return false
  if (busy.value || !owner.value || id.value !== circleId) return false
  busy.value = true
  try {
    await api.transferOwner(circleId, memberId, reason)
    await load()
    await refreshMembersAfterWrite()
    space.message('圈主已转让')
    reportFailure.clear('重试转让圈主')
  } catch (e) {
    report(e, () => transfer(member), '重试转让圈主')
  } finally {
    busy.value = false
  }
}
async function archive() {
  const report = reportFailure.capture()
  if (busy.value || !owner.value) return false
  const circleId = id.value
  busy.value = true
  try {
    const impact = await circleOrganization.impact(circleId)
    if (!owner.value || id.value !== circleId) return false
    if (!(await confirmation.ask({
      title: '归档影响范围',
      message: archiveImpactMessage(impact),
      confirmLabel: '确认归档',
      tone: 'danger',
    }))) return false
    if (!owner.value || id.value !== circleId) return false
    await api.archiveCircle(circleId)
    invite.value = undefined
    await load()
    await space.changed()
    space.message('圈子已归档')
    reportFailure.clear('重试归档圈子')
  } catch (e) {
    report(e, archive, '重试归档圈子')
  } finally {
    busy.value = false
  }
}
async function restore() {
  const report = reportFailure.capture()
  if (busy.value || !owner.value) return false
  busy.value = true
  try {
    await api.restoreCircle(id.value)
    await load()
    await space.changed()
    space.message('圈子已恢复')
    reportFailure.clear('重试恢复圈子')
  } catch (e) {
    report(e, restore, '重试恢复圈子')
  } finally {
    busy.value = false
  }
}
async function leave() {
  const report = reportFailure.capture(membersModal.value?.feedbackSurface)
  if (busy.value || !auth.user) return false
  const circleId = id.value
  const userId = auth.user.id
  const reason = await askMemberActionReason()
  if (!reason || busy.value || id.value !== circleId || auth.user?.id !== userId) return false
  if (
    !(await confirmation.ask({
      title: '退出这个圈子？',
      message: '退出后将无法继续浏览圈内记录、照片和历史通知。重新加入需要有效邀请。操作原因：' + reason,
      confirmLabel: '退出圈子',
      tone: 'danger',
    }))
  )
    return false
  if (busy.value || id.value !== circleId || auth.user?.id !== userId) return false
  busy.value = true
  try {
    await api.removeMember(circleId, userId, reason)
    memberOpen.value = false
    await space.changed()
    await router.push('/circles')
  } catch (e) {
    report(e, leave, '重试退出圈子')
  } finally {
    busy.value = false
  }
}
function update(post: Post) {
  pendingChanges?.set(post.id, post)
  posts.value = posts.value.map((p) => (p.id === post.id ? post : p))
  if (participatedOnly.value || recordSort.value !== 'newest') void load()
}
function deleted(postId: number) {
  pendingChanges?.set(postId, null)
  posts.value = posts.value.filter((post) => post.id !== postId)
}
</script>
<template>
  <PullToRefresh :refresh="refreshHome" :disabled="loading || !['all', 'memories'].includes(tab)">
  <RouterLink to="/circles" class="text-link circle-back-link"><ArrowLeft :size="13" aria-hidden="true" />回到我的圈子</RouterLink>
  <p v-if="error" class="error-text" role="alert">{{ error }}</p>
  <button v-if="error" type="button" class="button mt-3 mb-4" :disabled="loading" @click="load()">重试加载圈子</button>
  <div :aria-busy="loading" role="status" v-if="loading && !circle" class="loading">
    <LoaderCircle :size="18" class="spinner" />正在走进圈子…
  </div>
  <template v-if="circle"
    ><section class="circle-personality circle-reading-header" :class="{ 'circle-custom-cover': !!circle.coverMediaId }" aria-label="圈子封面和简介" data-circle-home-section="about" :style="circleThemeStyle(circle.theme)">
      <div class="circle-cover">
        <ResponsiveImage
          :src="circleCoverUrl(circle)"
          sizes="(max-width: 767px) 100vw, 900px"
          priority
          :alt="circle.name + '封面'"
          :style="{ objectPosition: '50% ' + (circle.coverPosition ?? 50) + '%' }"
        />
      </div>
      <div class="circle-about">
        <div class="circle-title-row">
          <div class="circle-title-copy">
            <h1>{{ circle.name }}</h1>
            <span class="circle-visibility"><LockKeyhole :size="12" aria-hidden="true" />{{ circle.status === 'ARCHIVED' ? '已归档' : '私密圈子' }}</span>
          </div>
        <div v-if="isManager" class="circle-heading-actions">
          <RouterLink v-if="isManager && tab !== 'all'" :to="'/circles/' + circle.id + '/requests'" class="button button-small">入圈申请<span v-if="circle.pendingJoinCount" class="join-count">{{ circle.pendingJoinCount }}</span></RouterLink>
            <details
              v-if="isManager"
              :ref="managerMenu.bind"
              class="circle-manager-menu"
              @keydown="managerMenu.onKeydown"
              @click="managerMenu.onClick"
            >
              <summary>圈子管理</summary>
              <div class="circle-manager-panel" aria-label="圈子管理操作">
                <button v-if="circle.status === 'ACTIVE'" type="button" class="button button-small" @click="editOpen = true">编辑圈子</button>
                <button v-if="circle.status === 'ACTIVE'" type="button" class="button button-small" @click="openInvite"><UserPlus :size="13" />邀请朋友</button>
                <button v-if="circle.status === 'ACTIVE'" type="button" class="button button-small" @click="loadInvites">管理邀请</button>
                <button v-if="circle.status === 'ACTIVE' && !circle.announcement && !editingAnnouncement" type="button" class="button button-small" @click="editingAnnouncement = true">添加公告</button>
                <button v-if="owner && circle.status === 'ACTIVE'" type="button" class="button button-small button-danger" @click="archive">归档</button>
                <button v-if="owner && circle.status === 'ARCHIVED'" type="button" class="button button-small" @click="restore">恢复</button>
              </div>
            </details>
        </div>
        </div>
        <p v-if="circle.description" :id="'circle-description-' + circle.id" class="circle-description">{{ visibleDescription }}</p>
        <button v-if="hasLongDescription" type="button" class="text-link circle-description-toggle" :aria-expanded="descriptionExpanded" :aria-controls="'circle-description-' + circle.id" @click="descriptionExpanded = !descriptionExpanded">{{ descriptionExpanded ? '收起圈子简介' : '展开圈子简介' }}</button>
        <p role="alert" v-if="circle.status === 'ARCHIVED'" class="error-text mt-3">
          这个圈子已归档，内容仍可查看，发布和邀请暂时关闭。
        </p>
      </div>
    </section>
        <section v-if="circle.announcement || editingAnnouncement" class="paper-panel p-4 mt-5 circle-home-announcement" aria-label="圈内公告" data-circle-home-section="announcement">
          <div class="flex items-center justify-between gap-3">
            <h2 class="text-[12px] text-[#587247]">圈内公告</h2>
            <button
              v-if="isManager && circle.status === 'ACTIVE' && !editingAnnouncement"
              class="text-link"
              @click="editingAnnouncement = true"
            >
              编辑公告
            </button>
          </div>
          <p v-if="!editingAnnouncement" class="post-text mt-2">
            {{ circle.announcement || '这个圈子还没有公告。' }}
          </p>
          <form :aria-busy="announcementBusy" v-else class="mt-3 space-y-3" @submit.prevent="saveAnnouncement">
            <textarea
              v-model="announcementText"
              aria-label="圈内公告内容"
              class="input !min-h-20"
              maxlength="2000"
              placeholder="写一条圈内成员都能看到的公告"
            />
            <div class="flex justify-end gap-2">
              <button
                class="button button-small"
                type="button"
                @click="editingAnnouncement = false"
              >
                取消</button
              ><button
                class="button button-primary button-small"
                :disabled="announcementBusy"
                type="submit"
              >
                保存公告
              </button>
            </div>
          </form>
        </section>

    <CircleHomeAttention v-if="tab === 'all'" :key="circle.id" :circle="circle" :refresh-key="space.refreshKey + homeRefreshKey" @access-lost="homeAccessLost" />
    <section :aria-label="['all', 'memories'].includes(tab) ? '最新记录' : '圈子内容'" class="circle-home-records" data-circle-home-section="records">
    <div class="feed-tabs circle-tabs">
      <div class="tabs circle-primary-tabs" role="group" aria-label="圈子主要内容">
        <button
          class="tab"
          type="button"
          :class="{ selected: tab === 'all' }"
          :aria-pressed="tab === 'all'"
          @click="tab = 'all'"
        >
          记录</button
        ><button
          class="tab"
          type="button"
          :class="{ selected: tab === 'activities' }"
          :aria-pressed="tab === 'activities'"
          @click="tab = 'activities'"
        >
          活动</button
        ><button
          class="tab"
          :class="{ selected: tab === 'photos' }"
          :aria-pressed="tab === 'photos'"
          @click="tab = 'photos'"
        >
          相册</button>
      </div>
      <details
        :ref="toolsMenu.bind"
        class="circle-tools-menu"
        @keydown="toolsMenu.onKeydown"
        @click="toolsMenu.onClick"
      >
        <summary>圈子工具<span v-if="circleToolLabel" class="circle-tool-current">{{ circleToolLabel }}</span></summary>
        <div class="circle-tool-groups">
          <section aria-label="回忆与陪伴"><h3>回忆与陪伴</h3><div class="tabs circle-tool-tabs">
            <button type="button" class="tab" :class="{ selected: tab === 'memories' }" :aria-pressed="tab === 'memories'" @click="tab = 'memories'">共同回忆</button>
            <RouterLink :to="'/circles/' + circle.id + '/habits'" class="tab circle-tool-link">共同习惯<ArrowUpRight :size="13" aria-hidden="true" /></RouterLink>
            <RouterLink :to="{ path: '/capsules', query: { circle: String(circle.id) } }" class="tab circle-tool-link">时间胶囊<ArrowUpRight :size="13" aria-hidden="true" /></RouterLink>
            <RouterLink :to="'/circles/' + circle.id + '/memory-calls'" class="tab circle-tool-link">回忆征集<ArrowUpRight :size="13" aria-hidden="true" /></RouterLink>
            <RouterLink :to="'/circles/' + circle.id + '/memory-games'" class="tab circle-tool-link">回忆小游戏<ArrowUpRight :size="13" aria-hidden="true" /></RouterLink>
            <button type="button" class="tab" :class="{ selected: tab === 'mood-journals' }" :aria-pressed="tab === 'mood-journals'" @click="tab = 'mood-journals'">心情手记</button>
          </div></section>
          <section aria-label="一起办事"><h3>一起办事</h3><div class="tabs circle-tool-tabs">
            <button type="button" class="tab" :class="{ selected: tab === 'checklists' }" :aria-pressed="tab === 'checklists'" @click="tab = 'checklists'">共同清单</button>
            <button type="button" class="tab" :class="{ selected: tab === 'ledgers' }" :aria-pressed="tab === 'ledgers'" @click="tab = 'ledgers'">账本</button>
            <button type="button" class="tab" :class="{ selected: tab === 'polls' }" :aria-pressed="tab === 'polls'" @click="tab = 'polls'">圈内投票</button>
            <button type="button" class="tab" :class="{ selected: tab === 'anniversaries' }" :aria-pressed="tab === 'anniversaries'" @click="tab = 'anniversaries'">纪念日</button>
          </div></section>
          <section aria-label="资料与足迹"><h3>资料与足迹</h3><div class="tabs circle-tool-tabs">
            <button type="button" class="tab" :class="{ selected: tab === 'footprints' }" :aria-pressed="tab === 'footprints'" @click="tab = 'footprints'">足迹地图</button>
            <button type="button" class="tab" :class="{ selected: tab === 'files' }" :aria-pressed="tab === 'files'" @click="tab = 'files'">文件资料</button>
            <button type="button" class="tab" :class="{ selected: tab === 'items' }" :aria-pressed="tab === 'items'" @click="tab = 'items'">共享物品</button>
          </div></section>
        </div>
      </details>
      <span v-if="tab === 'all' || tab === 'memories'" class="text-[11px] text-[#656e5c] circle-post-count">{{ circle.postCount }} 件小事</span>
    </div>
      <div v-if="tab === 'all' || tab === 'memories'" class="circle-home-heading">
        <h2>最新记录</h2>
        <RecordSort v-if="!participatedOnly" v-model="recordSort" />
        <button type="button" class="button button-primary button-small" :disabled="circle.status === 'ARCHIVED'" @click="space.openComposer('NOTE', circle.id)"><Plus :size="13" />记一下</button>
      </div>
      <label v-if="tab === 'all' || tab === 'memories'" class="content-photo-filter circle-participation-filter">
        <input type="checkbox" v-model="participatedOnly" />我参与过的共同回忆
      </label>
    <CircleSharedItems v-if="tab === 'items'" :key="circle.id" :circle-id="circle.id" :archived="circle.status === 'ARCHIVED'" :initial-id="Number(route.query.item) || undefined" />
    <MoodJournalView v-else-if="tab === 'mood-journals'" :key="circle.id" :circle-id="circle.id" />
    <CircleFiles v-else-if="tab === 'files'" :key="circle.id" :circle-id="circle.id" :archived="circle.status === 'ARCHIVED'" />
    <CircleLedgers v-else-if="tab === 'ledgers'" :key="circle.id" :circle-id="circle.id" :archived="circle.status === 'ARCHIVED'" />
    <CircleChecklists v-else-if="tab === 'checklists'" :key="circle.id" :circle-id="circle.id" :archived="circle.status === 'ARCHIVED'" />
    <CirclePolls v-else-if="tab === 'polls'" :key="circle.id" :circle-id="circle.id" :archived="circle.status === 'ARCHIVED'" />
    <CircleAlbum v-else-if="tab === 'photos'" :key="circle.id" :circle-id="circle.id" />
    <CircleActivities
      v-else-if="tab === 'activities'"
      :key="circle.id"
      :circle-id="circle.id"
      :initial-id="Number(route.query.activity) || undefined"
      :archived="circle.status === 'ARCHIVED'"
    />
    <CircleAnniversaries v-else-if="tab === 'anniversaries'" :key="circle.id" :circle-id="circle.id" :archived="circle.status === 'ARCHIVED'" :initial-id="Number(route.query.anniversary) || undefined" />
    <CircleFootprints v-else-if="tab === 'footprints'" :key="circle.id" :circle-id="circle.id" :archived="circle.status === 'ARCHIVED'" />
    <template v-else>
      <CirclePins v-if="pinsReady" :circle-id="circle.id" :kind="tab === 'memories' ? 'MEMORY' : undefined" />
      <CircleWeeklyQuestion v-if="tab === 'all'" :key="'weekly-' + circle.id" :circle-id="circle.id" :archived="circle.status === 'ARCHIVED'" :refresh-key="space.refreshKey + homeRefreshKey" @access-lost="homeAccessLost" />
      <PostCard
        v-for="(post, index) in posts"
        :key="post.id"
        :post="post"
        :priority="index === 0"
        @update="update"
        @deleted="deleted"
      />
      <div :aria-busy="loading" v-if="loading && !posts.length" class="loading" role="status">
        <LoaderCircle :size="18" class="spinner" />正在翻看圈内记录…
      </div>
      <EmptyState
        v-if="!loading && !error && !posts.length"
        :title="participatedOnly ? '还没有你参与过的共同回忆' : '这本故事，还没开始写'"
        :text="participatedOnly ? '自己发起或补充过的共同回忆会出现在这里。' : '记下一次见面、一张照片，或者一句只有你们懂的话。'"
      >
        <button
          v-if="participatedOnly"
          class="button mt-3"
          @click="participatedOnly = false"
        >查看全部记录</button>
        <button
          v-else
          class="button button-primary mt-3"
          :disabled="circle.status === 'ARCHIVED'"
          @click="space.openComposer('MEMORY', circle.id)"
        >
          <Plus :size="13" />留下第一段回忆
        </button>
      </EmptyState>
      <p :aria-busy="loading" v-if="loading && posts.length" class="field-hint" role="status">正在更新记录…</p>
      <button v-if="error" type="button" class="button" :disabled="loading" @click="load()">重新加载记录</button>
      <div v-if="tab === 'all'" class="mt-4" :aria-busy="loading">
        <button v-if="(cursor || sortCursor) && !error" type="button" class="button w-full" :disabled="loading" @click="load(true)">{{ loading ? '正在加载…' : '再往前翻翻' }}</button>
      </div>
      <ListContinuation v-else :enabled="!!(cursor || sortCursor) && !error" :loading="loading && !!posts.length" label="再往前翻翻" @more="load(true)" />
    </template>
    </section>
    <section class="paper-panel circle-home-entrances" aria-label="相册和成员入口" data-circle-home-section="entrances">
      <h2>相册和成员</h2>
      <div class="circle-home-entry-grid">
        <RouterLink :to="{ path: '/circles/' + circle.id, query: { tab: 'photos' } }" class="circle-home-entry"><span>圈子相册<small>翻翻大家留下的照片 →</small></span></RouterLink>
          <button type="button" class="circle-home-entry" @click="openMembers">
            <div class="avatar-stack">
              <Avatar
                v-for="user in circle.members.slice(0, 4)"
                :key="user.id"
                :user="user"
                :size="29"
              />
            </div>
            <span class="text-[11px] text-[#646e57]">{{ circle.memberCount }} 位成员</span>
          </button>

      </div>
        <RouterLink :to="'/circles/' + circle.id + '/welcome'" class="paper-panel flex items-center justify-between gap-3 p-4 mt-3 circle-welcome-entry">
          <span><strong class="block text-[13px] text-[#526d40]">新人欢迎页</strong><span class="block text-[11px] text-[#6d775f] mt-1">认识这个圈子，看看精选故事，也介绍一下自己。</span></span>
          <span class="text-[12px] text-[#617a4c] shrink-0">从这里开始 →</span>
        </RouterLink>

    </section>
  </template>
  </PullToRefresh>
  <BaseModal :open="inviteOpen" title="好朋友，就差你了" :busy="busy" @close="inviteOpen = false"
    ><div role="status" v-if="busy" class="loading"><LoaderCircle :size="18" class="spinner" />正在准备邀请…</div>
    <div v-if="invite && inviteState === 'used'" class="invite-completed" role="status">
      <span class="invite-completed-icon"><Check :size="24" aria-hidden="true" /></span>
      <h3>这条邀请已成功使用</h3>
      <p>
        {{
          usedByName ? usedByName + ' 已提交申请。' : '朋友已使用这条邀请。'
        }}请先在入圈申请中确认身份，通过后对方才能查看圈内内容。
      </p>
      <button class="button button-primary mt-4" :disabled="busy" @click="createInvite">
        邀请下一位朋友
      </button>
      <RouterLink
        :to="'/circles/' + id + '/requests'"
        class="button mt-3"
        @click="inviteOpen = false"
        >查看入圈申请</RouterLink
      >
    </div>
    <div
      v-else-if="invite && ['revoked', 'expired'].includes(inviteState)"
      class="invite-completed"
      role="status"
    >
      <h3>{{ inviteState === 'expired' ? '这条邀请已过期' : '这条邀请已失效' }}</h3>
      <p>旧链接不能再加入圈子，请为朋友准备一条新邀请。</p>
      <button class="button button-primary mt-4" :disabled="busy" @click="createInvite">
        生成新邀请
      </button>
    </div>
    <div v-else-if="invite" class="space-y-5">
      <p class="text-[12px] text-[#656f57]">
        这条邀请只给一位朋友。对方提交申请后链接立即绑定该账号，经圈主或管理员确认后才能加入「{{
          invite.circleName
        }}」。
      </p>
      <label class="field"
        ><span class="field-label">邀请链接</span
        ><input
          ref="inviteInput"
          class="input !text-[12px]"
          readonly
          :value="inviteUrl"
          @focus="($event.target as HTMLInputElement).select()"
      /></label>
      <div class="flex items-center justify-between gap-3">
        <span class="field-hint">{{ fullDate(invite.expiresAt) }}到期 · 仅 1 人使用</span
        ><button
          class="button button-primary"
          :disabled="busy || copying || inviteState !== 'available'"
          @click="copy"
        >
          <Check v-if="copied" :size="14" /><Copy v-else :size="14" />{{
            copied ? '已复制' : '复制链接'
          }}
        </button>
      </div>
      <p v-if="inviteState === 'checking'" class="field-hint" role="status">正在核对邀请状态…</p>
      <CopyGuidance v-if="manualCopy && inviteState === 'available'" />
      <p class="field-hint">请单独发给朋友，审批前核对账号和申请说明。转发链接也不能绕过审批。</p>
      <button class="text-link !text-[#876452]" :disabled="busy" @click="revoke">
        撤销这条邀请
      </button>
    </div>
    <div v-if="inviteCheckError" class="mt-4">
      <p class="error-text" role="alert">{{ inviteCheckError }}</p>
      <button class="button mt-3" @click="checkInvite">重新检查邀请</button>
    </div>
    <p v-if="inviteError" class="error-text mt-4" role="alert">{{ inviteError }}</p></BaseModal
  >
  <BaseModal
    ref="invitationsModal"
    :open="showInviteRecords && isManager"
    title="圈子邀请记录"
    @close="showInviteRecords = false"
  >
    <p :aria-busy="inviteLoading" role="status" v-if="inviteLoading" class="loading">正在读取邀请记录…</p>
    <p v-else-if="!inviteRows.length" class="field-hint">还没有邀请记录。</p>
    <div
      v-for="item in inviteRows"
      :key="item.id"
      class="py-3 border-b border-[#e8ecdf] flex items-center gap-3 text-[11px]"
    >
      <div class="flex-1 min-w-0">
        <div class="text-[#506444]">{{ item.creatorName }} 创建</div>
        <div class="field-hint">
          {{ item.useCount }} / {{ item.maxUses }} 人使用 ·
          {{ inviteStatus(item) }}
        </div>
      </div>
      <button
        v-if="
          !item.revoked &&
          (item.useCount === 0 || item.requestStatus === 'PENDING') &&
          circle?.status === 'ACTIVE'
        "
        class="text-link"
        @click="revokeRow(item.id)"
      >
        撤销
      </button>
    </div>
    <button class="button mt-4" type="button" :disabled="inviteLoading" @click="refreshInvites">
      刷新记录
    </button>
  </BaseModal>
  <BaseModal ref="membersModal" :open="memberOpen" title="圈子里的我们" :busy="busy" @close="memberOpen = false">
    <div v-if="isManager" class="member-category-tabs" role="group" aria-label="成员分类">
      <button class="tab" :class="{ selected: memberCategory === 'ADMIN' }" :aria-pressed="memberCategory === 'ADMIN'" @click="memberCategory = 'ADMIN'">管理员 <span>{{ administratorMembers.length }}</span></button>
      <button class="tab" :class="{ selected: memberCategory === 'MEMBER' }" :aria-pressed="memberCategory === 'MEMBER'" @click="memberCategory = 'MEMBER'">普通成员 <span>{{ ordinaryMembers.length }}</span></button>
      <button class="tab" :class="{ selected: memberCategory === 'PENDING' }" :aria-pressed="memberCategory === 'PENDING'" @click="memberCategory = 'PENDING'">待审核 <span>{{ pendingMemberCount }}</span></button>
    </div>
    <template v-if="memberCategory !== 'PENDING'">
      <p v-if="!visibleMemberList.length" class="field-hint py-5">这一类暂时还没有成员。</p>
      <div v-for="member in visibleMemberList" :key="member.user.id" class="flex gap-3 items-center py-3 border-b border-[#eff1e8]">
      <Avatar :user="member.user" :size="37" />
      <div class="flex-1">
        <div class="text-[12px] text-[#5b704d]">
          {{ member.user.displayName
          }}<span v-if="member.user.id === auth.user?.id" class="memory-tag ml-2">我</span
          ><span v-if="member.role === 'OWNER'" class="memory-tag ml-2">圈主</span>
        </div>
        <p class="text-[11px] text-[#676f5d] mt-1">{{ member.user.bio || '一起留下更多故事。' }}</p>
        <p class="text-[11px] text-[#858a7c] mt-1">加入于 {{ fullDate(member.joinedAt) }}</p>
      </div>
      <span v-if="member.role === 'ADMIN'" class="memory-tag">管理员</span>
      <div
        v-if="isManager && circle?.status === 'ACTIVE' && member.role !== 'OWNER' && (owner || member.role === 'MEMBER')"
        class="flex gap-1"
      >
        <button
          v-if="owner"
          class="icon-button"
          :aria-label="
            (member.role === 'ADMIN' ? '取消管理员' : '任命管理员') + member.user.displayName
          "
          :disabled="busy"
          @click="setRole(member)"
        >
          <Users :size="14" />
        </button>
        <button
          v-if="owner"
          class="icon-button"
          :aria-label="'转让圈主给' + member.user.displayName"
          :disabled="busy"
          @click="transfer(member)"
        >
          <Check :size="14" />
        </button>
        <button
          class="icon-button"
          :aria-label="'移出' + member.user.displayName"
          :disabled="busy"
          @click="remove(member)"
        >
          <Trash2 :size="14" />
        </button>
      </div>
      </div>
    </template>
    <div v-else class="member-pending-list">
      <p v-if="!pendingMemberRequests.length" class="field-hint py-5">目前没有待审核的申请。</p>
      <RouterLink v-for="request in pendingMemberRequests" :key="request.id!" :to="'/circles/' + id + '/requests?request=' + request.id" class="member-pending-row" @click="memberOpen = false">
        <span><strong>{{ request.applicant.displayName }}</strong><small>@{{ request.applicant.username }} · {{ request.message }}</small></span>
        <time>{{ request.createdAt ? fullDate(request.createdAt) : '刚刚' }}</time>
      </RouterLink>
      <RouterLink v-if="pendingMemberRequests.length" class="button button-primary w-full mt-4" :to="'/circles/' + id + '/requests'" @click="memberOpen = false">查看全部申请</RouterLink>
      <RouterLink v-if="pendingMemberNextCursor" class="text-link mt-3" :to="'/circles/' + id + '/requests'" @click="memberOpen = false">还有更多待审核申请，打开完整列表</RouterLink>
    </div>
    <button
      v-if="isManager && circle?.status === 'ACTIVE'"
      class="button button-primary mt-5"
      @click="inviteFromMembers"
    >
      <UserPlus :size="14" />再邀请一位朋友</button
    ><button v-if="!owner" class="button button-danger mt-5" @click="leave">退出圈子</button>
    <p class="field-hint mt-4 flex gap-2 items-center">
      <Users :size="12" />只有圈内成员能看到这个名单。
    </p>
  </BaseModal>
  <MemberActionReasonModal :open="memberActionReasonOpen" title="说明本次成员操作" description="为了让圈子成员管理更透明，请留下这次操作的原因。" :busy="busy" @cancel="cancelMemberActionReason" @submit="submitMemberActionReason" />
  <EditCircleModal v-if="circle" :circle="circle" :open="editOpen" @close="editOpen = false" />
</template>

<style scoped>
.circle-home-announcement { overflow-wrap: anywhere; }
.circle-home-announcement h2, .circle-home-records h2, .circle-home-entrances h2 { font-size: 15px; font-weight: 600; color: #526849; }
.circle-home-records, .circle-home-entrances { margin-top: 24px; }
.circle-home-heading { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px; }
.circle-home-records .circle-tabs { margin-top: 12px; }
.circle-home-entrances { padding: 18px; }
.circle-home-entry-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-top: 14px; }
.circle-home-entry { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; min-height: 64px; padding: 12px; text-align: left; border: 1px solid #e1e5d9; border-radius: 10px; color: #526849; font-size: 14px; overflow-wrap: anywhere; }
.circle-home-entry small { display: block; margin-top: 4px; color: #656e5c; font-size: 12px; }
.circle-home-entrances > a { min-height: 44px; overflow-wrap: anywhere; }
.circle-home-entrances .circle-welcome-entry { flex-wrap: wrap; }
.circle-welcome-entry > span { min-width: 0; max-width: 100%; }
.circle-welcome-entry > span:last-child { flex-shrink: 1; }
.circle-about > p, .circle-cover h1 { overflow-wrap: anywhere; }
.circle-home-announcement .text-link { min-height: 44px; }
@media (max-width: 480px) {
  .circle-home-entry-grid { grid-template-columns: minmax(0, 1fr); }
}
.circle-back-link { min-height: 44px; margin-bottom: 4px; }
.circle-reading-header { position: relative; }
.circle-back-link svg { flex-shrink: 0; }
.circle-reading-header .circle-cover { height: 72px; border-radius: 12px 12px 0 0; box-shadow: none; }
.circle-reading-header.circle-custom-cover .circle-cover { height: 144px; }
.circle-reading-header .circle-about { margin-top: 0; padding: 12px 14px; border-radius: 0 0 12px 12px; }
.circle-title-row { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.circle-title-copy { min-width: 0; flex: 1; }
.circle-title-copy h1 { margin: 0; color: var(--circle-color); font: 600 22px/1.4 'Songti SC', SimSun, serif; overflow-wrap: anywhere; }
.circle-visibility { display: inline-flex; align-items: center; gap: 5px; color: #596653; font-size: 12px; }
.circle-visibility svg { flex-shrink: 0; }
.circle-heading-actions { display: flex; flex: 0 1 auto; justify-content: flex-end; gap: 8px; flex-wrap: wrap; min-width: 0; max-width: 100%; margin-left: auto; }
.circle-description { margin-top: 6px; white-space: pre-wrap; overflow-wrap: anywhere; }
.circle-description-toggle { min-height: 44px; white-space: normal; text-align: left; }
.circle-home-records { margin-top: 8px; }
.circle-home-records > .circle-home-heading { flex-wrap: nowrap; gap: 8px; margin-top: 2px; }
.circle-home-records > .circle-home-heading h2 { flex-shrink: 0; }
.circle-home-records > .circle-home-heading > .button { flex-shrink: 0; min-height: 44px; }
.circle-heading-actions .circle-manager-panel { left: auto; right: 0; max-width: calc(100vw - 32px); }
.circle-home-heading > .record-sort { width: min(38%, 180px); min-width: 0; gap: 0; }
.circle-home-heading > .record-sort :deep(.filter-select-trigger) { min-height: 44px; padding-inline: 8px; gap: 5px; }
.circle-home-records .circle-tabs { margin-block: 0 10px; gap: 8px; }
.circle-home-records .circle-primary-tabs { flex: 0 1 auto; width: auto; gap: clamp(8px, 2vw, 24px) !important; }
.circle-home-records .circle-primary-tabs > .tab { justify-content: center; min-width: 44px; }
.circle-home-records .circle-tools-menu { margin-left: auto; }
.circle-home-records .circle-tools-menu > summary { padding-inline: 8px; }
.circle-home-records .circle-tools-menu[open] { flex-basis: 100%; }
:root[data-accessibility-large-text] .circle-home-records > .circle-home-heading { flex-wrap: wrap; }
:root[data-accessibility-large-text] .circle-home-heading > .record-sort { width: min(100%, 240px); }
:root[data-accessibility-large-text] .circle-title-row { flex-wrap: wrap; }
:root[data-accessibility-large-text] .circle-title-copy { flex-basis: 100%; }
:root[data-accessibility-large-text] .circle-reading-header .circle-cover { min-height: 8rem; }
@media (max-width: 767px) {
  .circle-reading-header .circle-cover { height: 48px; }
  .circle-reading-header.circle-custom-cover .circle-cover { height: 128px; }
  .circle-reading-header .circle-about { padding: 8px 12px; }
  .circle-title-copy h1 { font-size: 20px; }
  .circle-home-records .circle-primary-tabs { gap: 4px !important; }
}
</style>
