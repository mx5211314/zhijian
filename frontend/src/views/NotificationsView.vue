<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Bell, MessageCircle, Megaphone, ShieldCheck, Settings2 } from '@lucide/vue'
import AnnouncementTimeline from '../components/AnnouncementTimeline.vue'
import JoinRequestNotices from '../components/JoinRequestNotices.vue'
import OccasionNotices from '../components/OccasionNotices.vue'
import CapsuleNotices from '../components/CapsuleNotices.vue'
import SharedItemNotices from '../components/SharedItemNotices.vue'
import '../styles/shared-items.css'
import { useJoinRequestStore } from '../stores/join-requests'
import NotificationSettingsPanel from '../components/NotificationSettingsPanel.vue'
import NotificationCategoryList from '../components/NotificationCategoryList.vue'
import NotificationGroupList from '../components/NotificationGroupList.vue'
import SecurityEventsPanel from '../components/SecurityEventsPanel.vue'
import { categoryLabels, type NotificationCategory } from '../lib/notification-categories'
import { useNotificationUnreadStore } from '../stores/notification-unread'
import NotificationCategoryRead from '../components/NotificationCategoryRead.vue'
import FilterSelect from '../components/FilterSelect.vue'
import PageHeader from '../components/PageHeader.vue'
const unread = useNotificationUnreadStore()
const route = useRoute(),
  router = useRouter()
const joins = useJoinRequestStore()
const primaryCategories: NotificationCategory[] = ['comments', 'mentions', 'contributions', 'activities']
function refreshCategories() { void unread.refresh() }
onMounted(() => { refreshCategories(); void joins.load() })
const selectedCategory = computed(() =>
  primaryCategories.includes(route.query.tab as NotificationCategory)
    ? (route.query.tab as NotificationCategory)
    : undefined,
)
const settingsOpen = computed(() => route.query.settings === '1')
async function showSettings(open: boolean) {
  const query = { ...route.query }
  if (open) query.settings = '1'
  else delete query.settings
  await router.replace({ query })
}
const tab = computed(
  () =>
    selectedCategory.value ??
    (route.query.tab === 'security'
      ? 'security'
      : route.query.tab === 'items'
        ? 'items'
        : route.query.tab === 'capsules'
          ? 'capsules'
          : route.query.tab === 'occasions'
            ? 'occasions'
            : route.query.tab === 'requests'
              ? 'requests'
              : route.query.tab === 'responses'
                ? 'responses'
                : 'announcements'),
)
const secondaryTabs = ['comments', 'mentions', 'contributions', 'activities', 'requests', 'occasions', 'capsules', 'items'] as const
const additionalLabels = { requests: '入圈申请', occasions: '活动与纪念日', capsules: '时间胶囊', items: '共享物品与借还' }
const secondaryOptions = computed(() => [{ value: '', label: '选择其他提醒', disabled: true }, ...secondaryTabs.map(value => {
  const label = value in categoryLabels ? categoryLabels[value as NotificationCategory] : additionalLabels[value as keyof typeof additionalLabels]
  const count = unread.counts[value]
  return { value, label: label + (count ? ' · ' + count + ' 条未读' : '') }
})])
const secondaryTab = computed(() => secondaryTabs.some(value => value === tab.value) ? tab.value : '')
const primaryTabs = computed(() => [
  { value: 'responses' as const, label: '朋友互动', description: '评论、提及与共同回忆', icon: MessageCircle, count: unread.responses },
  { value: 'announcements' as const, label: '系统公告', description: '来自之间的更新与消息', icon: Megaphone, count: unread.counts.announcements },
  { value: 'security' as const, label: '账号安全', description: '登录设备与账号动态', icon: ShieldCheck, count: unread.counts.security },
])
async function setTab(
  value:
    | NotificationCategory
    | 'security'
    | 'announcements'
    | 'responses'
    | 'requests'
    | 'occasions'
    | 'capsules'
    | 'items',
) {
  if (value === 'requests') void joins.load()
  await router.replace({ query: { ...route.query, tab: value } })
}
</script>
<template>
  <section class="notifications-workspace" aria-label="通知中心">
  <PageHeader class="notification-center-header" eyebrow="消息与提醒" title="通知中心" description="评论、提及、共同回忆和账号动态，按分类查看。">
    <template #actions>
      <button type="button" class="button button-small" @click="showSettings(true)">
        <Settings2 :size="15" aria-hidden="true" />提醒设置
      </button>
    </template>
  </PageHeader>
  <NotificationSettingsPanel v-if="settingsOpen" @close="showSettings(false)" />
  <div class="inbox-layout">
  <div class="notification-center-tabs notification-category-cards" role="group" aria-label="通知分类">
    <button
      v-for="item in primaryTabs"
      :key="item.value"
      type="button"
      :aria-label="item.label + (item.count ? ' · ' + item.count + ' 条未读' : '')"
      :aria-pressed="tab === item.value"
      :class="{ selected: tab === item.value }"
      @click="setTab(item.value)"
    >
      <component :is="item.icon" :size="19" aria-hidden="true" />
      <span class="notification-category-copy"><strong>{{ item.label }}</strong><small>{{ item.description }}</small></span>
      <span v-if="item.count" class="notification-category-count">{{ item.count > 99 ? '99+' : item.count }}</span>
    </button>
    <div class="notification-secondary-filter"><span class="notification-filter-hint"><Bell :size="15" aria-hidden="true" />活动、申请与其他提醒</span>
    <FilterSelect :model-value="secondaryTab" label="其他提醒" label-hidden :options="secondaryOptions" @update:model-value="setTab($event as Parameters<typeof setTab>[0])" />
    </div>
  </div>
  <div class="inbox-content paper-panel">
  <NotificationCategoryRead :category="tab" />
  <NotificationGroupList
    v-if="selectedCategory && selectedCategory !== 'activities'"
    :key="selectedCategory"
    :category="selectedCategory"
    @read="refreshCategories"
  />
  <NotificationCategoryList
    v-else-if="selectedCategory === 'activities'"
    category="activities"
    @read="refreshCategories"
  />
  <template v-else-if="tab === 'security'"
    ><SecurityEventsPanel /><RouterLink class="button mb-5" to="/security"
      >管理登录设备与账号安全</RouterLink
    ></template
  >
  <SharedItemNotices v-else-if="tab === 'items'" />
  <CapsuleNotices v-else-if="tab === 'capsules'" />
  <OccasionNotices v-else-if="tab === 'occasions'" />
  <AnnouncementTimeline v-else-if="tab === 'announcements'" />
  <JoinRequestNotices v-else-if="tab === 'requests'" />
  <NotificationGroupList v-else @read="refreshCategories" />
  </div>
  </div>
  </section>
</template>
