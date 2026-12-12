<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import axios from 'axios'
import {
  CalendarDays,
  Check,
  Clock3,
  ChevronDown,
  ChevronUp,
  LoaderCircle,
  LockKeyhole,
  MapPin,
  Pencil,
  PenLine,
  Users,
} from '@lucide/vue'
import BaseModal from './BaseModal.vue'
import Avatar from './Avatar.vue'
import OccasionReminder from './OccasionReminder.vue'
import CircleFiles from './CircleFiles.vue'
import { api, errorMessage } from '../lib/api'
import {
  activityPhases,
  activityResponses,
  activityTimeRange,
  beijingInput,
  responseLabel,
} from '../lib/activity-time'
import { useConfirmationStore } from '../stores/confirmation'
import { useSpaceStore } from '../stores/space'
import type { ActivityParticipant, ActivityResponse, CircleActivity } from '../types'

const props = defineProps<{ circleId: number; activityId?: number; archived?: boolean }>()
const emit = defineEmits<{
  close: []
  changed: [activity: CircleActivity]
  edit: [activity: CircleActivity]
}>()
const confirmation = useConfirmationStore(),
  space = useSpaceStore()
const item = ref<CircleActivity>(),
  loading = ref(false),
  error = ref(''),
  busy = ref(false),
  stale = ref(false)
const responseTab = ref<ActivityResponse>('GOING'),
  participants = ref<ActivityParticipant[]>([])
const participantCursor = ref<number>(),
  participantLoading = ref(false),
  participantError = ref(''),
  participantRetryMore = ref(false)
const cancelReason = ref('')
const showCancellation = ref(false)
const managementOpen = ref(false)
const managementPanel = ref<HTMLDetailsElement>()
const managementTrigger = ref<HTMLElement>()
async function closeManagement() {
  managementOpen.value = false
  if (managementPanel.value) managementPanel.value.open = false
  closeCancellation()
  await nextTick()
  const trigger = managementTrigger.value
  trigger?.focus({ preventScroll: true })
  const box = trigger?.getBoundingClientRect()
  const modal = trigger?.closest('dialog')
  const bounds = modal?.getBoundingClientRect()
  const headerBottom = modal?.querySelector('.modal-header')?.getBoundingClientRect().bottom
  if (box && bounds && (box.top < (headerBottom ?? bounds.top) || box.bottom > bounds.bottom))
    trigger?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
}
function managementKeyboard(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !managementOpen.value || event.defaultPrevented) return
  event.preventDefault()
  event.stopPropagation()
  if (busy.value) return
  if (showCancellation.value) void keepActivity()
  else void closeManagement()
}
const cancelInput = ref<HTMLInputElement>()
const cancelTrigger = ref<HTMLButtonElement>()
function closeCancellation() {
  showCancellation.value = false
  cancelReason.value = ''
}
async function startCancellation() {
  showCancellation.value = true
  await nextTick()
  cancelInput.value?.focus()
}
async function keepActivity() {
  closeCancellation()
  await nextTick()
  cancelTrigger.value?.focus()
}
function toggleManagement(event: Event) {
  managementOpen.value = (event.target as HTMLDetailsElement).open
  if (!managementOpen.value) closeCancellation()
}
watch(
  () => item.value?.canCancel,
  (canCancel) => {
    if (!canCancel) closeCancellation()
  },
)
watch(stale, (value) => {
  if (value) closeCancellation()
})
let serial = 0,
  participantSerial = 0
let controller: AbortController | undefined, participantController: AbortController | undefined
const open = computed(() => props.activityId !== undefined)
const participantCount = computed(() =>
  !item.value
    ? 0
    : responseTab.value === 'GOING'
      ? item.value.goingCount
      : responseTab.value === 'TENTATIVE'
        ? item.value.tentativeCount
        : item.value.declinedCount,
)
async function load() {
  if (!props.activityId) return
  const request = ++serial
  controller?.abort()
  controller = new AbortController()
  loading.value = true
  error.value = ''
  try {
    const activity = await api.activity(props.circleId, props.activityId, controller.signal)
    if (request !== serial) return
    item.value = activity
    stale.value = false
    emit('changed', activity)
    void loadParticipants()
  } catch (cause) {
    if (request !== serial) return
    error.value = errorMessage(cause)
    stale.value = true
    if (axios.isAxiosError(cause) && [401, 403, 404].includes(cause.response?.status ?? 0)) {
      item.value = undefined
      participants.value = []
      participantSerial++
      participantController?.abort()
    }
  } finally {
    if (request === serial) loading.value = false
  }
}
watch(
  [() => props.circleId, () => props.activityId],
  () => {
    serial++
    participantSerial++
    controller?.abort()
    participantController?.abort()
    item.value = undefined
    participants.value = []
    participantCursor.value = undefined
    error.value = ''
    participantError.value = ''
    cancelReason.value = ''
    showCancellation.value = false
    managementOpen.value = false
    stale.value = false
    responseTab.value = 'GOING'
    busy.value = false
    loading.value = false
    if (props.activityId) void load()
  },
  { immediate: true },
)
async function loadParticipants(more = false) {
  if (!item.value || !props.activityId) return
  const request = ++participantSerial
  participantController?.abort()
  participantController = new AbortController()
  if (!more) {
    participants.value = []
    participantCursor.value = undefined
  }
  participantLoading.value = true
  participantError.value = ''
  participantRetryMore.value = more
  try {
    const page = await api.activityParticipants(
      props.circleId,
      props.activityId,
      responseTab.value,
      more ? participantCursor.value : undefined,
      participantController.signal,
    )
    if (request !== participantSerial) return
    const merged = more ? [...participants.value, ...page.items] : page.items
    participants.value = [...new Map(merged.map((row) => [row.user.id, row])).values()]
    participantCursor.value = page.nextCursor ?? undefined
    participantRetryMore.value = false
  } catch (cause) {
    if (request !== participantSerial) return
    participantError.value = errorMessage(cause)
    if (axios.isAxiosError(cause) && [401, 403, 404].includes(cause.response?.status ?? 0)) {
      participants.value = []
      participantCursor.value = undefined
      stale.value = true
      item.value = undefined
      error.value = participantError.value
    }
  } finally {
    if (request === participantSerial) participantLoading.value = false
  }
}
watch(responseTab, () => void loadParticipants())
onBeforeUnmount(() => {
  serial++
  participantSerial++
  controller?.abort()
  participantController?.abort()
})
async function action(run: (current: CircleActivity) => Promise<CircleActivity>) {
  if (busy.value || loading.value || stale.value || !item.value) return
  const current = item.value,
    request = serial
  busy.value = true
  error.value = ''
  try {
    const updated = await run(current)
    if (request !== serial) return
    item.value = updated
    if (!updated.canCancel) closeCancellation()
    emit('changed', updated)
    void loadParticipants()
  } catch (cause) {
    if (request !== serial) return
    error.value = errorMessage(cause)
    if (
      axios.isAxiosError(cause) &&
      [400, 401, 403, 404, 409].includes(cause.response?.status ?? 0)
    )
      stale.value = true
    if (axios.isAxiosError(cause) && [401, 403, 404].includes(cause.response?.status ?? 0)) {
      item.value = undefined
      participants.value = []
      participantSerial++
      participantController?.abort()
    }
  } finally {
    if (request === serial) busy.value = false
  }
}
function respond(value: ActivityResponse) {
  if (!item.value?.canRespond || item.value.myResponse === value) return
  void action((current) => api.respondActivity(props.circleId, current.id, value))
}
async function cancel() {
  if (!item.value?.canCancel || busy.value || stale.value) return
  const current = item.value,
    request = serial
  if (
    !(await confirmation.ask({
      title: '取消这次约定？',
      message: '活动将移到“已取消”，原来的信息和报名会保留，朋友不能再修改报名。',
      confirmLabel: '取消活动',
      cancelLabel: '保留约定',
      tone: 'danger',
    }))
  )
    return
  if (request !== serial || current.id !== item.value?.id) return
  await action((row) =>
    api.cancelActivity(props.circleId, row.id, row.revision, cancelReason.value.trim()),
  )
}
async function complete() {
  if (!item.value?.canComplete || busy.value || stale.value) return
  const request = serial
  if (
    !(await confirmation.ask({
      title: '这次见面已经结束？',
      message: '标记结束后会关闭报名。你们可以接着把这次见面写成共同回忆。',
      confirmLabel: '标记结束',
      cancelLabel: '还在进行',
    }))
  )
    return
  if (request !== serial) return
  await action((row) => api.completeActivity(props.circleId, row.id, row.revision))
}
async function writeMemory() {
  if (!item.value?.canWriteMemory || busy.value || stale.value) return
  const request = serial
  busy.value = true
  error.value = ''
  try {
    const template = await api.activityMemory(props.circleId, item.value.id)
    if (request !== serial) return
    busy.value = false
    emit('close')
    await nextTick()
    space.openComposer('MEMORY', template.circleId, template)
  } catch (cause) {
    if (request === serial) {
      error.value = errorMessage(cause)
      if (axios.isAxiosError(cause) && [400, 401, 403, 404].includes(cause.response?.status ?? 0))
        stale.value = true
      if (axios.isAxiosError(cause) && [401, 403, 404].includes(cause.response?.status ?? 0)) {
        item.value = undefined
        participants.value = []
      }
    }
  } finally {
    if (request === serial) busy.value = false
  }
}
</script>

<template>
  <BaseModal
    :open="open"
    title="这次见面"
    :busy="busy"
    class="activity-detail-modal occasion-detail-modal"
    mobile-full-screen
    @close="emit('close')"
  >
    <div :aria-busy="loading" v-if="loading && !item" class="loading" role="status">
      <LoaderCircle :size="18" class="spinner" />正在查看约定…
    </div>
    <div v-if="error" class="activity-load-error">
      <p class="error-text" role="alert">{{ error }}</p>
      <button type="button" class="button" :disabled="busy || loading" @click="load">
        重新查看活动
      </button>
    </div>
    <template v-if="item">
      <section class="activity-detail-overview">
        <span class="activity-status" :class="'phase-' + item.phase.toLowerCase()">{{
          activityPhases[item.phase]
        }}</span>
        <h3>{{ item.title }}</h3>
        <p>
          <CalendarDays :size="17" aria-hidden="true" /><time :datetime="item.startsAt"
            >{{ activityTimeRange(item.startsAt, item.endsAt)
            }}<small>北京时间 · UTC+8</small></time
          >
        </p>
        <p><MapPin :size="17" aria-hidden="true" />{{ item.location || '地点待商量' }}</p>
        <div class="activity-detail-creator">
          <Avatar :user="item.creator" :size="30" /><span>{{ item.creator.displayName }} 发起</span
          ><LockKeyhole :size="13" aria-hidden="true" /><span>仅圈友可见</span>
        </div>
        <p v-if="item.description" class="activity-description">{{ item.description }}</p>
        <p v-if="item.cancelReason" class="activity-cancel-reason">
          取消说明：{{ item.cancelReason }}
        </p>
      </section>
      <p v-if="item.registrationDeadline" class="activity-closed-note">
        报名截止（北京时间）：{{ beijingInput(item.registrationDeadline).replace('T', ' ') }}
      </p>
      <div class="occasion-detail-columns activity-detail-columns">
        <section class="activity-my-response" aria-label="我的报名">
          <div class="activity-response-heading">
            <h4>这次你来吗？</h4>
            <span>我：{{ responseLabel(item.myResponse) }}</span>
          </div>
          <div class="activity-response-options" role="group" aria-label="回复参加状态">
            <button
              v-for="response in activityResponses"
              :key="response.value"
              type="button"
              :aria-pressed="item.myResponse === response.value"
              :class="{ selected: item.myResponse === response.value }"
              :disabled="!item.canRespond || busy || loading || stale"
              @click="respond(response.value)"
            >
              <Check v-if="item.myResponse === response.value" :size="18" aria-hidden="true" />{{
                response.label
              }}
            </button>
          </div>
          <button
            v-if="item.myResponse && (item.canWithdraw ?? item.canRespond)"
            type="button"
            class="text-link activity-withdraw"
            :disabled="busy || loading || stale"
            @click="action((current) => api.withdrawActivity(circleId, current.id))"
          >
            撤回我的回复
          </button>
          <p v-if="!item.canRespond" class="activity-closed-note">
            {{
              item.phase === 'CANCELLED'
                ? '这次约定已取消，报名已关闭。'
                : item.phase === 'FINISHED'
                  ? '这次活动已结束，报名作为当时的约定保留。'
                  : item.registrationClosed
                    ? '报名已截止，仍可撤回已有回复。'
                    : '圈子已归档，报名暂时暂停。'
            }}
          </p>
        </section>
        <OccasionReminder
          :circle-id="circleId"
          kind="activities"
          :target-id="item.id"
          :reminder="item.reminder"
          :disabled="busy || loading || stale || (!item.canRespond && !item.canWithdraw)"
          @saved="item.reminder = $event"
        />
        <section
          v-if="item.goingCount + item.tentativeCount + item.declinedCount > 0 || participantError"
          class="activity-participants"
          aria-label="朋友的报名"
        >
          <h4><Users :size="17" aria-hidden="true" />看看谁会来</h4>
          <div class="activity-participant-tabs" role="group" aria-label="报名名单分类">
            <button
              v-for="response in activityResponses"
              :key="response.value"
              type="button"
              :aria-pressed="responseTab === response.value"
              :class="{ selected: responseTab === response.value }"
              @click="responseTab = response.value"
            >
              {{ response.label }}
              <strong>{{
                response.value === 'GOING'
                  ? item.goingCount
                  : response.value === 'TENTATIVE'
                    ? item.tentativeCount
                    : item.declinedCount
              }}</strong>
            </button>
          </div>
          <p
            :aria-busy="participantLoading"
            v-if="participantLoading && !participants.length"
            class="activity-participant-empty"
            role="status"
          >
            正在查看朋友的回复…
          </p>
          <p
            v-if="!participantLoading && !participantError && !participants.length"
            class="activity-participant-empty"
          >
            {{
              participantCount === 0
                ? '暂时没有朋友选择“' + responseLabel(responseTab) + '”。'
                : '名单有更新，刷新后再看看。'
            }}
          </p>
          <ul v-if="participants.length" class="activity-participant-grid">
            <li v-for="row in participants" :key="row.user.id">
              <Avatar :user="row.user" :size="34" /><span>{{ row.user.displayName }}</span>
            </li>
          </ul>
          <div v-if="participantError" class="activity-load-error">
            <p class="error-text" role="alert">{{ participantError }}</p>
            <button
              type="button"
              class="button"
              :disabled="participantLoading"
              @click="loadParticipants(participantRetryMore)"
            >
              重试查看报名名单
            </button>
          </div>
          <button
            v-if="participantCursor && !participantError"
            type="button"
            class="button activity-more"
            :disabled="participantLoading"
            @click="loadParticipants(true)"
          >
            查看更多报名
          </button>
        </section>
        <p v-else class="activity-participant-empty">还没有人回复，选一个参加状态吧。</p>
        <section v-if="item.canWriteMemory" class="activity-memory-invitation">
          <span><PenLine :size="23" aria-hidden="true" /></span>
          <div>
            <h4>见过的面，值得留一页</h4>
            <p>带上这次的时间和地点，写下你的那一刻。</p>
          </div>
          <button
            type="button"
            class="button button-primary"
            :disabled="busy || loading || stale"
            @click="writeMemory"
          >
            写共同回忆
          </button>
        </section>
      </div>
      <CircleFiles
        v-if="!stale"
        :key="'activity-files-' + item.id"
        :circle-id="circleId"
        :activity-id="item.id"
        :archived="archived"
        compact
        collapse-empty
      />
      <details
        v-if="item.canEdit || item.canCancel || item.canComplete"
        ref="managementPanel"
        class="activity-management-menu"
        :open="managementOpen"
        @toggle="toggleManagement"
        @keydown="managementKeyboard"
      >
        <summary ref="managementTrigger" :aria-expanded="managementOpen">
          <span>管理活动</span>
          <span class="activity-management-state" aria-hidden="true"
            >{{ managementOpen ? '收起' : '展开' }}<ChevronDown :size="15"
          /></span>
        </summary>
        <p class="field-hint activity-management-hint">修改约定、标记结束或取消活动。</p>
        <div class="activity-management">
          <button
            v-if="item.canEdit"
            type="button"
            class="button"
            :disabled="busy || loading || stale"
            @click="emit('edit', item)"
          >
            <Pencil :size="15" aria-hidden="true" />编辑活动
          </button>
          <button
            v-if="item.canComplete"
            type="button"
            class="button"
            :disabled="busy || loading || stale"
            @click="complete"
          >
            <Clock3 :size="15" aria-hidden="true" />标记结束
          </button>
          <button
            v-if="item.canCancel && !showCancellation"
            ref="cancelTrigger"
            type="button"
            class="text-link activity-cancel-button"
            :disabled="busy || loading || stale"
            @click="startCancellation"
          >
            取消活动
          </button>
          <div
            v-if="item.canCancel && showCancellation"
            class="activity-cancel-controls"
            role="group"
            aria-label="取消活动说明与确认"
          >
            <label class="field"
              ><span class="field-label">取消说明 <span class="activity-optional">选填</span></span
              ><input
                v-model="cancelReason"
                ref="cancelInput"
                class="input"
                maxlength="300"
                placeholder="如果计划有变，告诉朋友原因"
                :disabled="busy || stale" /></label
            ><button
              type="button"
              class="text-link activity-cancel-button"
              :disabled="busy || loading || stale"
              @click="cancel"
            >
              继续取消活动
            </button>
            <button type="button" class="text-link" :disabled="busy" @click="keepActivity">
              保留活动
            </button>
          </div>
        </div>
        <button
          type="button"
          class="button activity-management-close"
          :disabled="busy"
          @click="closeManagement"
        >
          <ChevronUp :size="15" aria-hidden="true" />收起活动管理
        </button>
      </details>
    </template>
  </BaseModal>
</template>

<style scoped>
.activity-management-menu {
  margin-top: 20px;
  min-width: 0;
  border: 1px solid var(--visual-line, var(--theme-line));
  border-radius: 10px;
}
.activity-management-menu > summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  min-height: 44px;
  padding: 12px;
  cursor: pointer;
  list-style: none;
  font-size: 13px;
}
.activity-management-menu > summary::-webkit-details-marker {
  display: none;
}
.activity-management-state {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  gap: 6px;
  font-size: 12px;
}
.activity-management-menu[open] > summary {
  border-bottom: 1px solid var(--visual-line, var(--theme-line));
}
.activity-management-menu[open] .activity-management-state svg {
  transform: rotate(180deg);
}
.activity-management-hint {
  padding: 12px 12px 0;
}
.activity-management-close {
  margin: 8px 12px 12px;
  max-width: calc(100% - 24px);
}
.activity-management-menu .activity-management {
  margin-top: 0;
  padding: 4px 12px;
  border-top: 0;
}
.activity-management-menu .button,
.activity-management-menu .text-link {
  min-height: 44px;
}
.activity-management-menu .activity-cancel-controls {
  flex-wrap: wrap;
  align-items: center;
}
.activity-cancel-controls .field {
  flex-basis: 100%;
  min-width: 0;
}
.activity-cancel-controls input {
  min-width: 0;
}
</style>
