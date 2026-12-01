<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Settings2 } from '@lucide/vue'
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
  <header class="notification-center-header">
    <div class="section-kicker">NEWS & CONNECTIONS</div>
    <h1 class="page-title mt-3">通知中心</h1>
    <p class="page-description">评论、提及、共同回忆和账号动态，按分类查看。</p>
    <button type="button" class="button button-small mt-4" @click="showSettings(true)">
      <Settings2 :size="15" aria-hidden="true" />提醒设置
    </button>
  </header>
  <NotificationSettingsPanel v-if="settingsOpen" @close="showSettings(false)" />
  <div class="notification-center-tabs" role="group" aria-label="通知分类">
    <button
      type="button"
      :aria-pressed="tab === 'responses'"
      :class="{ selected: tab === 'responses' }"
      @click="setTab('responses')"
    >
      朋友互动<span v-if="unread.responses">{{ unread.responses }}</span>
    </button>
    <button
      v-for="category in primaryCategories"
      :key="category"
      type="button"
      :aria-pressed="tab === category"
      :class="{ selected: tab === category }"
      @click="setTab(category)"
    >
      {{ categoryLabels[category]
      }}<span v-if="unread.counts[category]">{{ unread.counts[category] }}</span>
    </button>
    <button
      type="button"
      :aria-pressed="tab === 'requests'"
      :class="{ selected: tab === 'requests' }"
      @click="setTab('requests')"
    >
      入圈申请<span v-if="unread.counts.requests">{{ unread.counts.requests }}</span>
    </button>
    <button
      type="button"
      :aria-pressed="tab === 'announcements'"
      :class="{ selected: tab === 'announcements' }"
      @click="setTab('announcements')"
    >
      系统公告<span v-if="unread.counts.announcements">{{ unread.counts.announcements }}</span>
    </button>
    <button
      type="button"
      :aria-pressed="tab === 'security'"
      :class="{ selected: tab === 'security' }"
      @click="setTab('security')"
    >
      账号安全<span v-if="unread.counts.security">{{ unread.counts.security }}</span>
    </button>
    <button
      type="button"
      :aria-pressed="tab === 'occasions'"
      :class="{ selected: tab === 'occasions' }"
      @click="setTab('occasions')"
    >
      活动与纪念日<span v-if="unread.counts.occasions">{{ unread.counts.occasions }}</span>
    </button>
    <button
      type="button"
      :aria-pressed="tab === 'capsules'"
      :class="{ selected: tab === 'capsules' }"
      @click="setTab('capsules')"
    >
      时间胶囊<span v-if="unread.counts.capsules">{{ unread.counts.capsules }}</span>
    </button>
    <button
      type="button"
      :aria-pressed="tab === 'items'"
      :class="{ selected: tab === 'items' }"
      @click="setTab('items')"
    >
      共享物品与借还<span v-if="unread.counts.items">{{ unread.counts.items }}</span>
    </button>
  </div>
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
</template>
