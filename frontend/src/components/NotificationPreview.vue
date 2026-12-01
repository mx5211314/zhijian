<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { ArrowRight, Bell, LoaderCircle, Megaphone } from '@lucide/vue'
import { useRoute, useRouter } from 'vue-router'
import { useSpaceStore } from '../stores/space'
import { useNotificationGroupStore } from '../stores/notification-groups'
import NotificationGroupItem from './NotificationGroupItem.vue'
import { useNoticeStore } from '../stores/notice'
import { errorMessage } from '../lib/api'
import { notificationLocation } from '../lib/notification-navigation'
import { fullDate } from '../lib/format'
import JoinRequestNotices from './JoinRequestNotices.vue'
import OccasionNotices from './OccasionNotices.vue'
import CapsuleNotices from './CapsuleNotices.vue'
import { useCapsuleNoticeStore } from '../stores/capsule-notices'
import { useOccasionStore } from '../stores/occasions'
import { useNotificationPreferenceStore } from '../stores/notification-preferences'
import { useJoinRequestStore } from '../stores/join-requests'
import { useNotificationUnreadStore } from '../stores/notification-unread'
import NotificationCategoryRead from './NotificationCategoryRead.vue'
import SharedItemNotices from './SharedItemNotices.vue'
import NotificationCategoryList from './NotificationCategoryList.vue'
import NotificationGroupList from './NotificationGroupList.vue'
import FilterSelect from './FilterSelect.vue'
import SecurityEventsPanel from './SecurityEventsPanel.vue'
import {
  categoryLabels,
  type NotificationCategory as InteractionCategory,
} from '../lib/notification-categories'
import type { NotificationCategory } from '../lib/notification-unread'

const space = useSpaceStore(),
  notice = useNoticeStore(),
  route = useRoute(),
  router = useRouter()
const open = ref(false),
  tab = ref<NotificationCategory>('announcements'),
  panel = ref<HTMLElement>(),
  trigger = ref<HTMLButtonElement>()
const panelHeight = ref('calc(100dvh - 110px)')
function fitPanel() {
  if (!open.value || !panel.value) return
  panelHeight.value =
    Math.max(100, window.innerHeight - panel.value.getBoundingClientRect().top - 16) + 'px'
}
watch(open, async (value) => {
  if (value) {
    await nextTick()
    if (!open.value || !panel.value) return
    fitPanel()
    window.addEventListener('resize', fitPanel)
    window.addEventListener('scroll', fitPanel, true)
  } else {
    window.removeEventListener('resize', fitPanel)
    window.removeEventListener('scroll', fitPanel, true)
  }
})
watch(
  () => route.query.notification,
  (value) => {
    if (value !== undefined) open.value = false
  },
)
const joins = useJoinRequestStore()
const occasions = useOccasionStore()
const capsuleNotices = useCapsuleNoticeStore()
const notificationAlerts = useNotificationPreferenceStore()
const groups = useNotificationGroupStore()
watch(
  () => space.notifications,
  (items, previous) => {
    if (
      open.value &&
      items.map((item) => item.id).join(',') !== previous.map((item) => item.id).join(',')
    )
      void groups.load().catch(() => {})
  },
)
const unread = useNotificationUnreadStore()
const totalUnread = computed(() => unread.total)
const interactionCategories: InteractionCategory[] = [
  'comments',
  'mentions',
  'contributions',
  'activities',
]
const selectedInteraction = computed(() =>
  interactionCategories.includes(tab.value as InteractionCategory)
    ? (tab.value as InteractionCategory)
    : undefined,
)
const labels: Record<NotificationCategory, string> = {
  ...categoryLabels,
  items: '共享物品与借还',
  capsules: '时间胶囊',
  occasions: '活动与纪念日',
  requests: '入圈申请',
  announcements: '系统公告',
  security: '账号安全',
  responses: '朋友互动',
}
const previewGroups: { id: string; label: string; categories: NotificationCategory[] }[] = [
  {
    id: 'friends',
    label: '朋友互动',
    categories: ['responses', 'comments', 'mentions', 'contributions'],
  },
  {
    id: 'circles',
    label: '圈子动态',
    categories: ['activities', 'items', 'capsules', 'occasions', 'requests'],
  },
  { id: 'system', label: '系统消息', categories: ['security', 'announcements'] },
]
const selectedGroup = computed(
  () => previewGroups.find((group) => group.categories.includes(tab.value)) ?? previewGroups[2]!,
)
const categoryOptions = computed(() =>
  selectedGroup.value.categories.map((category) => ({
    value: category,
    label: category === 'responses' ? '全部互动' : labels[category],
    description: unread.counts[category] ? unread.counts[category] + ' 条未读' : undefined,
  })),
)
function selectCategory(value: string) {
  const category = selectedGroup.value.categories.find((item) => item === value)
  if (category) tab.value = category
}
function groupCount(categories: NotificationCategory[]) {
  return categories.reduce(
    (total, category) => total + (category === 'responses' ? 0 : unread.counts[category]),
    0,
  )
}
function selectGroup(categories: NotificationCategory[]) {
  tab.value = categories.find((category) => unread.counts[category]) ?? categories[0]!
}
const busy = ref(false),
  actionError = ref('')
const failedResponse = ref<{ id: number; postId: number }>()
async function toggle(event?: MouseEvent) {
  const preferred: NotificationCategory =
    (
      [
        'security',
        'items',
        'capsules',
        'activities',
        'occasions',
        'requests',
        'announcements',
        'comments',
        'mentions',
        'contributions',
      ] as const
    ).find((category) => unread.counts[category]) ?? 'announcements'
  if (window.matchMedia('(max-width: 700px)').matches) {
    open.value = false
    await router.push({ path: '/notifications', query: { tab: preferred } })
    return
  }
  open.value = !open.value
  if (open.value) {
    actionError.value = ''
    tab.value = preferred
    void notice.load()
    void joins.load()
    void occasions.load()
    void capsuleNotices.load()
    void notificationAlerts.refresh()
    void unread.refresh()
    void groups.load().catch(() => {})
    try {
      await space.load()
    } catch {
      /* 各模块错误在预览中显示。 */
    }
    await nextTick()
    if (event?.detail === 0 && open.value && document.activeElement === trigger.value)
      panel.value
        ?.querySelector<HTMLButtonElement>('.notification-preview-groups button')
        ?.focus({ preventScroll: true })
  }
}
function outside(event: PointerEvent) {
  if (
    !(event.target instanceof Node) ||
    panel.value?.contains(event.target) ||
    trigger.value?.contains(event.target) ||
    (event.target instanceof Element && !!event.target.closest('[data-notification-preview-menu]'))
  )
    return
  open.value = false
}
function escape(event: KeyboardEvent) {
  if (event.key === 'Escape' && open.value && !event.defaultPrevented) {
    open.value = false
    trigger.value?.focus()
  }
}
document.addEventListener('pointerdown', outside)
document.addEventListener('keydown', escape)
onBeforeUnmount(() => {
  window.removeEventListener('resize', fitPanel)
  window.removeEventListener('scroll', fitPanel, true)
  document.removeEventListener('pointerdown', outside)
  document.removeEventListener('keydown', escape)
})
async function showAnnouncement(id: number) {
  open.value = false
  await router.push({
    path: '/notifications',
    query: { tab: 'announcements', announcement: String(id) },
  })
}
async function showResponse(id: number, postId: number) {
  if (busy.value) return
  busy.value = true
  actionError.value = ''
  failedResponse.value = undefined
  try {
    await router.push(notificationLocation(route, id))
    open.value = false
  } catch (cause) {
    actionError.value = errorMessage(cause)
    failedResponse.value = { id, postId }
  } finally {
    busy.value = false
  }
}
async function all() {
  open.value = false
  await router.push({ path: '/notifications', query: { tab: tab.value } })
}
</script>

<template>
  <div class="notification-preview">
    <button
      ref="trigger"
      type="button"
      class="icon-button notification-trigger"
      aria-label="查看通知"
      :aria-expanded="open"
      :aria-controls="open ? 'notification-preview-panel' : undefined"
      @click="toggle"
    >
      <Bell :size="19" aria-hidden="true" /><span
        v-if="totalUnread"
        class="notification-count"
        role="img"
        :aria-label="totalUnread + ' 条未读通知'"
        >{{ totalUnread > 99 ? '99+' : totalUnread }}</span
      >
    </button>
    <section
      v-if="open"
      id="notification-preview-panel"
      ref="panel"
      class="notification-popover"
      :style="{ '--notification-panel-height': panelHeight }"
      aria-label="通知预览"
    >
      <header>
        <h2>通知</h2>
        <span>{{ totalUnread ? totalUnread + ' 条未读' : '暂时没有未读' }}</span>
      </header>
      <div class="notification-preview-body" tabindex="0" aria-label="最近通知预览">
        <div class="notification-preview-groups" role="group" aria-label="通知分组">
          <button
            v-for="group in previewGroups"
            :key="group.id"
            type="button"
            :class="{ selected: selectedGroup.id === group.id }"
            :aria-label="group.label"
            :aria-pressed="selectedGroup.id === group.id"
            @click="selectGroup(group.categories)"
          >
            <span>{{ group.label }}</span
            ><small
              v-if="groupCount(group.categories)"
              role="img"
              :aria-label="groupCount(group.categories) + ' 条未读'"
              >{{ groupCount(group.categories) > 99 ? '99+' : groupCount(group.categories) }}</small
            >
          </button>
        </div>
        <FilterSelect
          class="notification-preview-category"
          :model-value="tab"
          label="通知分类"
          :options="categoryOptions"
          menu-context="notification-preview"
          @update:model-value="selectCategory"
        />
        <div class="notification-preview-content">
          <NotificationCategoryRead :category="tab" />
          <p v-if="actionError" class="error-text" role="alert">{{ actionError }}</p>
          <button
            v-if="actionError && failedResponse"
            type="button"
            class="button button-small"
            :disabled="busy"
            @click="showResponse(failedResponse.id, failedResponse.postId)"
          >
            重试打开回应
          </button>
          <NotificationGroupList
            v-if="selectedInteraction && selectedInteraction !== 'activities'"
            :key="selectedInteraction"
            :category="selectedInteraction"
            preview
            @read="unread.refresh"
            @navigate="open = false"
          />
          <NotificationCategoryList
            v-else-if="selectedInteraction === 'activities'"
            category="activities"
            preview
            @read="unread.refresh"
          />
          <SecurityEventsPanel v-else-if="tab === 'security'" preview />
          <SharedItemNotices v-else-if="tab === 'items'" compact />
          <CapsuleNotices v-else-if="tab === 'capsules'" preview @navigate="open = false" />
          <OccasionNotices v-else-if="tab === 'occasions'" preview @navigate="open = false" />
          <template v-else-if="tab === 'announcements'">
            <p v-if="notice.error" class="error-text" role="alert">{{ notice.error }}</p>
            <button
              v-if="notice.error"
              type="button"
              class="button button-small"
              :disabled="notice.loading"
              @click="notice.load"
            >
              重试加载公告
            </button>
            <div
              :aria-busy="notice.loading"
              role="status"
              v-if="notice.loading && !notice.items.length"
              class="loading"
            >
              <LoaderCircle :size="16" class="spinner" />正在查看公告…
            </div>
            <button
              v-for="item in notice.items.slice(0, 3)"
              :key="item.id"
              type="button"
              class="notice-preview-item"
              :class="{ unread: !item.read }"
              @click="showAnnouncement(item.id)"
            >
              <span class="notice-preview-icon"><Megaphone :size="18" aria-hidden="true" /></span
              ><span
                ><strong>{{ item.title }}</strong
                ><small
                  >{{ fullDate(item.occurredOn) }} ·
                  {{ item.kind === 'UPDATE' ? '功能更新' : '站点通知' }}</small
                ><span>{{ item.summary }}</span></span
              ><i v-if="!item.read" aria-label="未读" />
            </button>
            <p
              v-if="!notice.loading && !notice.error && !notice.items.length"
              class="notice-preview-empty"
            >
              新功能与站点消息会在这里告诉你。
            </p>
          </template>
          <JoinRequestNotices v-else-if="tab === 'requests'" preview @navigate="open = false" />
          <template v-else>
            <p v-if="groups.error" class="error-text" role="alert">
              {{ groups.error }}
            </p>
            <button
              v-if="groups.error"
              type="button"
              class="button button-small"
              :disabled="groups.loading"
              @click="groups.load().catch(() => {})"
            >
              重试加载回应
            </button>
            <p
              :aria-busy="groups.loading"
              v-if="groups.loading && !groups.items.length"
              class="loading"
              role="status"
            >
              <LoaderCircle :size="16" class="spinner" />正在取回回应…
            </p>
            <NotificationGroupItem
              v-for="group in groups.items.slice(0, 3)"
              :key="group.id"
              :group="group"
              :busy="busy"
              preview
              @open="(item) => showResponse(item.id, item.postId)"
            />
            <p
              v-if="groups.loaded && !groups.loading && !groups.error && !groups.items.length"
              class="notice-preview-empty"
            >
              朋友的评论和回忆补充会出现在这里。
            </p>
          </template>
        </div>
      </div>
      <button type="button" class="notification-preview-all" @click="all">
        查看全部{{ labels[tab] }}<ArrowRight :size="16" aria-hidden="true" />
      </button>
    </section>
  </div>
</template>
