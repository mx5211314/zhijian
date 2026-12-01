<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import axios from 'axios'
import {
  ArrowRight,
  Bell,
  CalendarDays,
  CalendarPlus,
  Check,
  Clock3,
  LoaderCircle,
  MapPin,
  RefreshCw,
  Users,
} from '@lucide/vue'
import { api, errorMessage } from '../lib/api'
import {
  activityDateParts,
  activityPhases,
  activityTimeRange,
  beijingInput,
  responseLabel,
} from '../lib/activity-time'
import { useSpaceStore } from '../stores/space'
import type { ActivityFilter, CircleActivity } from '../types'
import ActivityEditorModal from './ActivityEditorModal.vue'
import ActivityDetailModal from './ActivityDetailModal.vue'

const props = defineProps<{ circleId: number; archived: boolean; initialId?: number }>()
const space = useSpaceStore()
const filter = ref<ActivityFilter>('upcoming'),
  items = ref<CircleActivity[]>([])
const cursor = ref<string>(),
  error = ref(''),
  loading = ref(false),
  retryMore = ref(false)
const editorOpen = ref(false),
  selectedId = ref<number>(),
  editing = ref<CircleActivity>()
let serial = 0
let controller: AbortController | undefined
const monthGroups = computed(() => {
  const groups = new Map<string, { key: string; label: string; items: CircleActivity[] }>()
  for (const item of items.value) {
    const key = beijingInput(item.startsAt).slice(0, 7)
    if (!groups.has(key))
      groups.set(key, { key, label: `${key.slice(0, 4)} 年 ${Number(key.slice(5))} 月`, items: [] })
    groups.get(key)!.items.push(item)
  }
  return [...groups.values()]
})
const empty = computed(
  () =>
    ({
      upcoming: ['下一次见面，从这里开始', '吃顿饭、散个步，或者约一次远行。把时间留给熟悉的人。'],
      past: ['还没有结束的活动', '等一次见面结束，就可以把它接着写成共同回忆。'],
      cancelled: ['没有取消的约定', '临时变动的活动会留在这里，不会和待参加的活动混在一起。'],
    })[filter.value],
)
async function load(more = false) {
  const request = ++serial
  controller?.abort()
  controller = new AbortController()
  if (!more) {
    items.value = []
    cursor.value = undefined
  }
  loading.value = true
  error.value = ''
  retryMore.value = more
  try {
    const page = await api.activities(
      props.circleId,
      { filter: filter.value, cursor: more ? cursor.value : undefined },
      controller.signal,
    )
    if (request !== serial) return
    const merged = more ? [...items.value, ...page.items] : page.items
    items.value = [...new Map(merged.map((item) => [item.id, item])).values()]
    cursor.value = page.nextCursor ?? undefined
    retryMore.value = false
  } catch (cause) {
    if (request === serial) {
      error.value = errorMessage(cause)
      if (axios.isAxiosError(cause) && [401, 403, 404].includes(cause.response?.status ?? 0)) {
        items.value = []
        cursor.value = undefined
        retryMore.value = false
        selectedId.value = undefined
        editorOpen.value = false
      }
    }
  } finally {
    if (request === serial) loading.value = false
  }
}
watch([() => props.circleId, filter, () => space.refreshKey], () => void load(), {
  immediate: true,
})
watch(
  () => props.circleId,
  () => {
    selectedId.value = undefined
    editorOpen.value = false
    editing.value = undefined
  },
)
watch(
  [() => props.circleId, () => props.initialId],
  ([, value]) => {
    const id = Number(value)
    if (Number.isSafeInteger(id) && id > 0) selectedId.value = id
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  serial++
  controller?.abort()
})
function create() {
  editing.value = undefined
  editorOpen.value = true
}
function edit(activity: CircleActivity) {
  selectedId.value = undefined
  editing.value = activity
  editorOpen.value = true
}
async function saved(activity: CircleActivity) {
  if (activity.circleId !== props.circleId) return
  const wasEditing = !!editing.value
  editorOpen.value = false
  selectedId.value = activity.id
  const target: ActivityFilter =
    activity.phase === 'FINISHED'
      ? 'past'
      : activity.phase === 'CANCELLED'
        ? 'cancelled'
        : 'upcoming'
  if (filter.value !== target) filter.value = target
  else await load()
  space.message(wasEditing ? '这次约定已更新，报名会保留。' : '活动已发起，圈友现在可以回复参加。')
  editing.value = undefined
}
function changed(activity: CircleActivity) {
  const target: ActivityFilter =
    activity.phase === 'CANCELLED'
      ? 'cancelled'
      : activity.phase === 'FINISHED'
        ? 'past'
        : 'upcoming'
  if (filter.value !== target) filter.value = target
  else items.value = items.value.map((item) => (item.id === activity.id ? activity : item))
}
</script>

<template>
  <section class="circle-activities" aria-label="圈内小活动">
    <header class="activity-section-heading">
      <div>
        <span class="activity-eyebrow">圈内约定</span>
        <h2>总要再见一面</h2>
        <p>约好下一次，也留下这一次。</p>
      </div>
      <button
        v-if="!archived"
        type="button"
        class="button button-primary activity-new"
        @click="create"
      >
        <CalendarPlus :size="18" aria-hidden="true" />发起活动
      </button>
    </header>
    <div class="activity-toolbar">
      <div class="activity-filters" role="group" aria-label="活动视图">
        <button
          type="button"
          :class="{ selected: filter === 'upcoming' }"
          :aria-pressed="filter === 'upcoming'"
          @click="filter = 'upcoming'"
        >
          接下来
        </button>
        <button
          type="button"
          :class="{ selected: filter === 'past' }"
          :aria-pressed="filter === 'past'"
          @click="filter = 'past'"
        >
          已结束
        </button>
        <button
          type="button"
          :class="{ selected: filter === 'cancelled' }"
          :aria-pressed="filter === 'cancelled'"
          @click="filter = 'cancelled'"
        >
          已取消
        </button>
      </div>
      <button
        type="button"
        class="icon-button"
        aria-label="刷新活动"
        :disabled="loading"
        @click="load()"
      >
        <RefreshCw :size="17" aria-hidden="true" />
      </button>
    </div>
    <p v-if="archived" class="activity-archive-note">
      圈子已归档。约定还在这里，报名和新活动暂时暂停。
    </p>
    <div v-if="error" class="activity-load-error">
      <p class="error-text" role="alert">{{ error }}</p>
      <button type="button" class="button" :disabled="loading" @click="load(retryMore)">
        {{ retryMore ? '重试加载更多活动' : '重新加载活动' }}
      </button>
    </div>
    <div :aria-busy="loading" v-if="loading && !items.length" class="loading" role="status">
      <LoaderCircle :size="18" class="spinner" />正在翻看我们的约定…
    </div>
    <div v-if="!loading && !error && !items.length" class="activity-empty">
      <span class="activity-empty-icon"><CalendarDays :size="32" aria-hidden="true" /></span>
      <h3>{{ empty[0] }}</h3>
      <p>{{ empty[1] }}</p>
      <button
        v-if="filter === 'upcoming' && !archived"
        type="button"
        class="button button-primary"
        @click="create"
      >
        约一次见面 <ArrowRight :size="16" aria-hidden="true" />
      </button>
    </div>
    <div class="activity-agenda">
      <section
        v-for="group in monthGroups"
        :key="group.key"
        class="activity-month-group"
        :aria-label="group.label"
      >
        <h3 class="activity-month-heading">{{ group.label }}<span aria-hidden="true"></span></h3>
        <div class="activity-list">
          <article
            v-for="item in group.items"
            :key="item.id"
            class="activity-card"
            :data-activity-id="item.id"
            :class="{ 'activity-card-cancelled': item.phase === 'CANCELLED' }"
          >
            <div class="activity-date" aria-hidden="true">
              <span>{{ activityDateParts(item.startsAt).month }}</span
              ><strong>{{ activityDateParts(item.startsAt).day }}</strong
              ><span>{{ activityDateParts(item.startsAt).week }}</span>
            </div>
            <div class="activity-card-body">
              <div class="activity-card-top">
                <span class="activity-status" :class="'phase-' + item.phase.toLowerCase()">{{
                  activityPhases[item.phase]
                }}</span
                ><span class="activity-creator">{{ item.creator.displayName }} 发起</span>
              </div>
              <h4 class="activity-title">
                <button type="button" @click="selectedId = item.id">{{ item.title }}</button>
              </h4>
              <p class="activity-card-time">
                <Clock3 :size="14" aria-hidden="true" /><time :datetime="item.startsAt">{{
                  activityTimeRange(item.startsAt, item.endsAt)
                }}</time>
              </p>
              <p class="activity-card-place">
                <MapPin :size="14" aria-hidden="true" />{{ item.location || '地点待商量' }}
              </p>
              <p
                v-if="item.registrationDeadline && item.phase === 'UPCOMING'"
                class="activity-deadline"
                :class="{ closed: item.registrationClosed }"
              >
                <Clock3 :size="13" aria-hidden="true" />
                <template v-if="item.registrationClosed">报名已截止</template>
                <template v-else
                  >{{
                    beijingInput(item.registrationDeadline).slice(5).replace('T', ' ')
                  }}
                  截止报名</template
                >
              </p>
              <p v-if="item.cancelReason" class="activity-card-note">
                取消说明：{{ item.cancelReason }}
              </p>
              <p v-else-if="item.description" class="activity-card-note">{{ item.description }}</p>
              <footer class="activity-card-footer">
                <div class="activity-card-people">
                  <span class="activity-attending"
                    ><Users :size="15" aria-hidden="true" />{{ item.goingCount }} 人参加<span
                      v-if="item.tentativeCount"
                    >
                      · {{ item.tentativeCount }} 人待定</span
                    ></span
                  >
                  <span
                    v-if="item.reminder?.enabled && item.phase === 'UPCOMING'"
                    class="activity-reminder-state"
                    ><Bell :size="13" aria-hidden="true" />提醒已开</span
                  >
                </div>
                <button
                  type="button"
                  class="activity-card-action"
                  :class="{ 'has-response': !!item.myResponse }"
                  @click="selectedId = item.id"
                >
                  <Check v-if="item.myResponse === 'GOING'" :size="15" aria-hidden="true" />{{
                    item.phase === 'FINISHED'
                      ? '回看这次见面'
                      : item.phase === 'CANCELLED'
                        ? '查看详情'
                        : item.myResponse
                          ? '我：' + responseLabel(item.myResponse)
                          : item.registrationClosed
                            ? '查看详情'
                            : '回复参加'
                  }}<ArrowRight :size="15" aria-hidden="true" />
                </button>
              </footer>
            </div>
          </article>
        </div>
      </section>
    </div>
    <button
      v-if="cursor && !error"
      type="button"
      class="button activity-more"
      :disabled="loading"
      @click="load(true)"
    >
      <LoaderCircle v-if="loading" :size="16" class="spinner" aria-hidden="true" />查看更多活动
    </button>
    <ActivityEditorModal
      :open="editorOpen"
      :circle-id="circleId"
      :activity="editing"
      @close="editorOpen = false"
      @saved="saved"
    />
    <ActivityDetailModal
      :circle-id="circleId"
      :activity-id="selectedId"
      :archived="archived"
      @close="selectedId = undefined"
      @changed="changed"
      @edit="edit"
    />
  </section>
</template>
