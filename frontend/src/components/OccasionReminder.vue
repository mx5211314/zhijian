<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useId, watch } from 'vue'
import { Bell, CalendarPlus, LoaderCircle } from '@lucide/vue'
import { api, errorMessage } from '../lib/api'
import { reminderOptions, saveCalendar } from '../lib/occasion'
import type { OccasionReminder } from '../types'
const props = defineProps<{
  circleId: number
  kind: 'activities' | 'anniversaries'
  targetId: number
  reminder?: OccasionReminder
  disabled?: boolean
}>()
const emit = defineEmits<{ saved: [value: OccasionReminder] }>()
const id = useId(),
  enabled = ref(false),
  minutes = ref(60),
  busy = ref(false),
  error = ref(''),
  feedback = ref('')
let serial = 0
watch(
  () => [props.circleId, props.kind, props.targetId, props.reminder] as const,
  ([circleId, kind, targetId], previous) => {
    serial++
    busy.value = false
    error.value = ''
    // 同一事项保存后的父组件回写只同步表单，成功反馈保留到下一次操作。
    if (circleId !== previous?.[0] || kind !== previous?.[1] || targetId !== previous?.[2]) {
      feedback.value = ''
    }
    enabled.value = props.reminder?.enabled ?? false
    minutes.value = props.reminder?.minutesBefore ?? (props.kind === 'activities' ? 60 : 1440)
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  serial++
})
const dirty = computed(
  () =>
    enabled.value !== (props.reminder?.enabled ?? false) ||
    minutes.value !== (props.reminder?.minutesBefore ?? (props.kind === 'activities' ? 60 : 1440)),
)
async function save() {
  if (busy.value || props.disabled) return
  const request = serial
  busy.value = true
  error.value = ''
  feedback.value = ''
  try {
    const result = await api.occasionReminder(props.circleId, props.kind, props.targetId, {
      enabled: enabled.value,
      minutesBefore: minutes.value,
    })
    if (request !== serial) return
    emit('saved', result)
    feedback.value = result.enabled ? '个人提醒已保存' : '已关闭这项提醒'
  } catch (cause) {
    if (request === serial) error.value = errorMessage(cause)
  } finally {
    if (request === serial) busy.value = false
  }
}
async function calendar() {
  if (busy.value) return
  const request = serial
  busy.value = true
  error.value = ''
  feedback.value = ''
  try {
    const blob = await api.occasionCalendar(props.circleId, props.kind, props.targetId)
    if (request !== serial) return
    saveCalendar(blob, `${props.kind}-${props.targetId}.ics`)
    feedback.value = '日历文件已导出，请导入个人日历。后续变更需重新导出。'
  } catch (cause) {
    if (request === serial) error.value = errorMessage(cause)
  } finally {
    if (request === serial) busy.value = false
  }
}
</script>
<template>
  <section class="occasion-reminder" aria-label="我的提醒设置">
    <div class="occasion-section-heading">
      <span class="occasion-section-icon"><Bell :size="18" aria-hidden="true" /></span>
      <div>
        <h4>只提醒我</h4>
        <p class="occasion-hint">你的设置，只对自己生效。</p>
      </div>
    </div>
    <p class="occasion-reminder-explainer">
      {{
        kind === 'activities'
          ? '选择参加或待定后，开始提醒才会生效。默认提前 1 小时。'
          : '每年重复，以纪念日当天北京时间 09:00 为准。'
      }}
    </p>
    <div class="occasion-reminder-options">
      <label class="occasion-toggle">
        <span
          >接收这项提醒<small aria-hidden="true">{{
            disabled ? '当前仅可查看' : enabled ? '到时在站内提醒你' : '开启后选择提醒时间'
          }}</small></span
        >
        <input
          v-model="enabled"
          aria-label="接收这项提醒"
          type="checkbox"
          :disabled="busy || disabled"
        />
      </label>
      <div class="occasion-reminder-timing">
        <label :for="id" class="occasion-lead-label">提前多久提醒</label>
        <select :id="id" v-model="minutes" class="input" :disabled="busy || disabled || !enabled">
          <option v-for="option in reminderOptions" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </select>
      </div>
      <button
        type="button"
        class="button button-small"
        :disabled="busy || disabled || !dirty"
        @click="save"
      >
        保存提醒
      </button>
    </div>
    <p v-if="error" class="error-text" role="alert">{{ error }}</p>
    <p v-if="feedback" class="occasion-feedback" role="status">{{ feedback }}</p>
    <p class="occasion-channel-note">仅站内提醒，不发送短信或系统推送。</p>
    <div class="occasion-calendar">
      <h5><CalendarPlus :size="16" aria-hidden="true" />也记在个人日历里</h5>
      <p class="occasion-hint">导出后由你选择导入；后续时间地点变更需重新导出。</p>
      <button type="button" class="button button-small" :disabled="busy" @click="calendar">
        <LoaderCircle v-if="busy" :size="16" class="spinner" aria-hidden="true" /><CalendarPlus
          v-else
          :size="16"
          aria-hidden="true"
        />添加到个人日历
      </button>
    </div>
  </section>
</template>
