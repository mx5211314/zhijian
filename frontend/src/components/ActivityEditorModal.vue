<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import { CalendarDays, ChevronDown, LoaderCircle, LockKeyhole, MapPin } from '@lucide/vue'
import axios from 'axios'
import BaseModal from './BaseModal.vue'
import { useSaveState } from '../composables/use-save-state'
import SaveFeedback from './SaveFeedback.vue'
import { api, errorMessage } from '../lib/api'
import {
  activityInstant,
  activityRequestKey,
  beijingInput,
  validateActivityTime,
} from '../lib/activity-time'
import { useConfirmationStore } from '../stores/confirmation'
import type { ActivityInput, CircleActivity } from '../types'

const props = defineProps<{ open: boolean; circleId: number; activity?: CircleActivity }>()
const emit = defineEmits<{ close: []; saved: [activity: CircleActivity] }>()
const confirmation = useConfirmationStore()
const title = ref(''),
  description = ref(''),
  location = ref(''),
  start = ref(''),
  end = ref(''),
  deadline = ref('')
const error = ref(''),
  busy = ref(false),
  conflict = ref(false),
  baseline = ref('')
const revision = ref(0),
  requestKey = ref('')
const unconfirmed = ref<(ActivityInput & { requestKey: string }) | undefined>()
let serial = 0
let pendingCircleId: number | undefined
const editing = computed(() => !!props.activity)
const formId = useId()
const form = ref<HTMLFormElement>()
const deadlineOpen = ref(false)
const validationRequested = ref(false)
const fieldErrors = computed(() => {
  if (!validationRequested.value) return {}
  const errors: Partial<Record<'title' | 'start' | 'end' | 'deadline', string>> = {}
  const startsAt = activityInstant(start.value)
  const endsAt = activityInstant(end.value)
  if (!title.value.trim()) errors.title = '给这次见面起个名字吧。'
  if (!startsAt) errors.start = '请选择 2000 到 2100 年之间的有效开始时间。'
  if (!endsAt) errors.end = '请选择 2000 到 2100 年之间的有效结束时间。'
  else if (startsAt) errors.end = validateActivityTime(start.value, end.value)
  if (deadline.value) {
    const cutoff = activityInstant(deadline.value)
    if (!cutoff) errors.deadline = '请选择 2000 到 2100 年之间的有效报名截止时间。'
    else if (startsAt && cutoff > startsAt) errors.deadline = '报名截止不能晚于开始时间。'
  }
  return errors
})
async function focusFirstError() {
  const request = serial
  if (fieldErrors.value.deadline) deadlineOpen.value = true
  await nextTick()
  if (!props.open || request !== serial) return
  const input = form.value?.querySelector<HTMLInputElement>('[aria-invalid="true"]')
  input?.focus({ preventScroll: true })
  input?.closest('.field')?.scrollIntoView({ block: 'center', behavior: 'auto' })
}
const snapshot = computed(() =>
  JSON.stringify([
    title.value,
    description.value,
    start.value,
    end.value,
    location.value,
    deadline.value,
  ]),
)
function fill(activity?: CircleActivity) {
  title.value = activity?.title ?? ''
  description.value = activity?.description ?? ''
  location.value = activity?.location ?? ''
  const tomorrow = beijingInput(Date.now() + 86400_000).slice(0, 10)
  start.value = activity ? beijingInput(activity.startsAt) : tomorrow + 'T18:00'
  end.value = activity ? beijingInput(activity.endsAt) : tomorrow + 'T20:00'
  revision.value = activity?.revision ?? 0
  deadline.value = activity?.registrationDeadline ? beijingInput(activity.registrationDeadline) : ''
  deadlineOpen.value = !!deadline.value
  validationRequested.value = false
  baseline.value = snapshot.value
}
watch(
  [() => props.open, () => props.circleId],
  ([open]) => {
    serial++
    busy.value = false
    if (!open) return
    if (!props.activity && unconfirmed.value && pendingCircleId === props.circleId) {
      error.value = '上次提交还没确认。可以重试原提交核对，或者返回列表查看已有活动。'
      return
    }
    fill(props.activity)
    requestKey.value = activityRequestKey()
    unconfirmed.value = undefined
    error.value = ''
    conflict.value = false
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  serial++
})
async function save() {
  if (busy.value || conflict.value) return
  error.value = ''
  validationRequested.value = true
  if (Object.values(fieldErrors.value).some(Boolean)) {
    await focusFirstError()
    return
  }
  const data: ActivityInput = {
    title: title.value.trim(),
    description: description.value.trim(),
    location: location.value.trim(),
    startsAt: activityInstant(start.value)!,
    endsAt: activityInstant(end.value)!,
    registrationDeadline: deadline.value ? activityInstant(deadline.value)! : null,
  }
  if (!saveState.start()) return
  busy.value = true
  const request = serial
  try {
    let saved: CircleActivity
    if (props.activity)
      saved = await api.editActivity(props.circleId, props.activity.id, {
        ...data,
        revision: revision.value,
      })
    else {
      // 连接中断不能判断是否已落库，原封不动重试相同幂等键。
      unconfirmed.value ??= { ...data, requestKey: requestKey.value }
      pendingCircleId = props.circleId
      saved = await api.createActivity(props.circleId, unconfirmed.value)
    }
    if (request !== serial) return
    saveState.succeed()
    unconfirmed.value = undefined
    pendingCircleId = undefined
    baseline.value = snapshot.value
    emit('saved', saved)
  } catch (cause) {
    if (request !== serial) return
    saveState.fail(cause)
    error.value = errorMessage(cause)
    if (axios.isAxiosError(cause) && cause.response && cause.response.status < 500) {
      unconfirmed.value = undefined
      pendingCircleId = undefined
      conflict.value = cause.response.status === 409 && editing.value
    }
    if (unconfirmed.value)
      error.value += '\n提交结果还没确认，点击“重试原提交”即可核对，不会重复创建。'
  } finally {
    if (request === serial) busy.value = false
  }
}
async function reloadLatest() {
  if (busy.value || !props.activity) return
  const request = serial
  if (
    !(await confirmation.ask({
      title: '读取最新约定？',
      message: '这次尚未保存的修改将被最新活动内容替换。',
      confirmLabel: '读取最新',
      cancelLabel: '保留修改',
    }))
  )
    return
  if (request !== serial || !props.activity) return
  busy.value = true
  try {
    const latest = await api.activity(props.circleId, props.activity.id)
    if (request !== serial) return
    if (!latest.canEdit) {
      error.value = '活动已开始、取消或圈子已归档，不能继续编辑。'
      return
    }
    fill(latest)
    conflict.value = false
    error.value = ''
  } catch (cause) {
    if (request === serial) error.value = errorMessage(cause)
  } finally {
    if (request === serial) busy.value = false
  }
}
async function close() {
  if (busy.value) return
  const request = serial
  if (unconfirmed.value) {
    if (
      await confirmation.ask({
        title: '返回活动列表？',
        message:
          '上次请求可能已经保存。返回后先刷新查看；再次打开发起表单仍会核对原提交，不会直接创建重复活动。',
        confirmLabel: '返回列表',
        cancelLabel: '继续核对',
      })
    ) {
      if (request === serial) emit('close')
    }
    return
  }
  if (
    snapshot.value !== baseline.value &&
    !(await confirmation.ask({
      title: '放弃这次编辑？',
      message: '活动内容还没有保存。继续编辑可以保留它们。',
      confirmLabel: '放弃编辑',
      cancelLabel: '继续编辑',
      tone: 'danger',
    }))
  )
    return
  if (request !== serial) return
  emit('close')
}
const saveState = useSaveState({
  snapshot: () => snapshot.value,
  active: () => props.open,
  identity: () => props.circleId,
  busy,
  canRetry: () => !conflict.value,
  retry: save,
})
</script>

<template>
  <BaseModal
    :open="open"
    :title="editing ? '编辑这次约定' : '约一次见面'"
    :busy="busy"
    class="activity-editor"
    mobile-full-screen
    @close="close"
  >
    <form ref="form" :aria-busy="busy" class="activity-form" novalidate @submit.prevent="save">
      <p class="activity-private">
        <LockKeyhole :size="15" aria-hidden="true" />只在这个圈子里，和熟悉的人约好时间。
      </p>
      <p class="field-hint">标有 * 的为必填项，其余为选填。</p>
      <fieldset :disabled="busy || !!unconfirmed" class="activity-fields">
        <label class="field"
          ><span class="field-label"
            ><span :id="formId + '-title-label'">活动名称</span>
            <span aria-hidden="true">*</span></span
          >
          <input
            v-model="title"
            class="input"
            :aria-labelledby="formId + '-title-label'"
            :aria-invalid="!!fieldErrors.title"
            :aria-describedby="fieldErrors.title ? formId + '-title-error' : undefined"
            required
            maxlength="80"
            placeholder="例如：周末一起吃顿饭"
            autofocus
          />
          <span
            v-if="fieldErrors.title"
            :id="formId + '-title-error'"
            class="field-error"
            role="alert"
            >{{ fieldErrors.title }}</span
          >
        </label>
        <div class="activity-time-heading">
          <CalendarDays :size="17" aria-hidden="true" /><strong>什么时候见</strong
          ><span>北京时间 · UTC+8</span>
        </div>
        <div class="activity-time-fields">
          <label class="field"
            ><span class="field-label"
              ><span :id="formId + '-start-label'">开始时间</span>
              <span aria-hidden="true">*</span></span
            ><input
              v-model="start"
              class="input"
              :aria-labelledby="formId + '-start-label'"
              :aria-invalid="!!fieldErrors.start"
              :aria-describedby="fieldErrors.start ? formId + '-start-error' : undefined"
              type="datetime-local"
              required
              min="2000-01-01T00:00"
              max="2100-12-31T23:59"
              step="60"
            /><span
              v-if="fieldErrors.start"
              :id="formId + '-start-error'"
              class="field-error"
              role="alert"
              >{{ fieldErrors.start }}</span
            ></label
          >
          <label class="field"
            ><span class="field-label"
              ><span :id="formId + '-end-label'">结束时间</span>
              <span aria-hidden="true">*</span></span
            ><input
              v-model="end"
              class="input"
              :aria-labelledby="formId + '-end-label'"
              :aria-invalid="!!fieldErrors.end"
              :aria-describedby="fieldErrors.end ? formId + '-end-error' : undefined"
              type="datetime-local"
              required
              min="2000-01-01T00:00"
              max="2100-12-31T23:59"
              step="60"
            /><span
              v-if="fieldErrors.end"
              :id="formId + '-end-error'"
              class="field-error"
              role="alert"
              >{{ fieldErrors.end }}</span
            ></label
          >
        </div>
        <label class="field"
          ><span class="field-label flex items-center gap-1.5"
            ><MapPin :size="15" aria-hidden="true" />见面地点
            <span class="activity-optional">选填</span></span
          >
          <input
            v-model="location"
            class="input"
            maxlength="80"
            placeholder="餐厅名字、集合点，也可以是线上"
          />
        </label>
        <label class="field"
          ><span class="field-label">想说点什么 <span class="activity-optional">选填</span></span>
          <textarea
            v-model="description"
            class="input"
            maxlength="2000"
            rows="3"
            placeholder="带什么、怎么集合，或者只是说一句好久不见。"
          />
        </label>
        <div class="activity-deadline-settings">
          <button
            type="button"
            class="text-link activity-deadline-toggle"
            :aria-expanded="deadlineOpen"
            :aria-controls="formId + '-deadline-panel'"
            @click="deadlineOpen = !deadlineOpen"
          >
            <ChevronDown :size="16" :class="{ 'is-open': deadlineOpen }" aria-hidden="true" />
            设置报名截止时间<span class="activity-optional">{{
              deadline ? '已设置' : '选填'
            }}</span>
          </button>
          <div v-show="deadlineOpen" :id="formId + '-deadline-panel'">
            <label class="field">
              <span :id="formId + '-deadline-label'" class="field-label"
                >报名截止时间 <span class="activity-optional">选填</span></span
              >
              <input
                v-model="deadline"
                type="datetime-local"
                class="input"
                :aria-labelledby="formId + '-deadline-label'"
                :aria-invalid="!!fieldErrors.deadline"
                :aria-describedby="
                  [
                    formId + '-deadline-hint',
                    fieldErrors.deadline ? formId + '-deadline-error' : undefined,
                  ]
                    .filter(Boolean)
                    .join(' ')
                "
                min="2000-01-01T00:00"
                :max="start || '2100-12-31T23:59'"
                step="60"
              />
              <span
                v-if="fieldErrors.deadline"
                :id="formId + '-deadline-error'"
                class="field-error"
                role="alert"
                >{{ fieldErrors.deadline }}</span
              >
              <small :id="formId + '-deadline-hint'" class="field-hint"
                >留空不设截止；截止后仍可撤回报名。北京时间。</small
              >
            </label>
          </div>
        </div>
      </fieldset>
      <SaveFeedback :state="saveState" />
      <p v-if="error" class="error-text" role="alert">{{ error }}</p>
      <button v-if="conflict" type="button" class="button" :disabled="busy" @click="reloadLatest">
        读取最新约定
      </button>
      <div class="modal-footer activity-form-actions">
        <button class="button min-h-11" type="button" :disabled="busy" @click="close">
          {{ unconfirmed ? '返回活动列表' : editing ? '取消编辑' : '先不约了' }}
        </button>
        <button class="button button-primary" type="submit" :disabled="busy || conflict">
          <LoaderCircle v-if="busy" :size="16" class="spinner" aria-hidden="true" />{{
            unconfirmed && !busy ? '重试原提交' : saveState.label(editing ? '保存修改' : '发起活动')
          }}
        </button>
      </div>
    </form>
  </BaseModal>
</template>

<style scoped>
#app .activity-editor .input[aria-invalid='true'] {
  border-color: var(--theme-danger);
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--theme-danger) 20%, transparent);
}
.activity-deadline-toggle {
  min-height: 44px;
  max-width: 100%;
  gap: 6px;
  flex-wrap: wrap;
  text-align: left;
}
.activity-deadline-toggle .is-open {
  transform: rotate(180deg);
}
.activity-deadline-settings .field {
  margin-top: 6px;
}
</style>
