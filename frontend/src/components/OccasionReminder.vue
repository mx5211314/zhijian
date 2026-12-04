<script setup lang="ts">
import AppSelect from './AppSelect.vue'
import { onBeforeUnmount, ref, useId, watch } from 'vue'
import { Bell, CalendarDays, Download, LoaderCircle } from '@lucide/vue'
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
  saving = ref(false),
  error = ref(''),
  feedback = ref('')
let serial = 0
watch(
  () => [props.circleId, props.kind, props.targetId, props.reminder] as const,
  ([circleId, kind, targetId], previous) => {
    serial++
    busy.value = false
    saving.value = false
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
async function save(value: OccasionReminder = { enabled: enabled.value, minutesBefore: minutes.value }) {
  if (busy.value || props.disabled) return
  const request = serial
  busy.value = true
  saving.value = true
  error.value = ''
  feedback.value = ''
  try {
    const result = await api.occasionReminder(props.circleId, props.kind, props.targetId, value)
    if (request !== serial) return
    enabled.value = result.enabled
    minutes.value = result.minutesBefore
    emit('saved', result)
    feedback.value = result.enabled ? '个人提醒已保存' : '已关闭这项提醒'
  } catch (cause) {
    if (request === serial) error.value = '提醒保存未确认，页面保留原设置。请重试或重新打开确认。' + errorMessage(cause)
  } finally {
    if (request === serial) { busy.value = false; saving.value = false }
  }
}
function changeEnabled(event: Event) {
  const input = event.target as HTMLInputElement
  const next = input.checked
  // 开关只展示已确认的状态，失败时不会留下已开启的假象。
  input.checked = enabled.value
  void save({ enabled: next, minutesBefore: minutes.value })
}
function changeMinutes(event: Event) {
  const select = event.target as HTMLSelectElement
  const next = Number(select.value)
  select.value = String(minutes.value)
  void save({ enabled: enabled.value, minutesBefore: next })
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
    feedback.value = '日历文件已导出。请打开下载的 .ics 文件，在日历应用中确认导入。后续时间或地点变更需重新导出。'
  } catch (cause) {
    if (request === serial) error.value = errorMessage(cause)
  } finally {
    if (request === serial) busy.value = false
  }
}
</script>
<template>
  <section class="occasion-reminder" aria-label="我的提醒设置" :aria-busy="busy">
    <div class="occasion-section-heading">
      <span class="occasion-section-icon"><Bell :size="18" aria-hidden="true" /></span>
      <div>
        <h4>只提醒我</h4>
        <p class="occasion-hint">修改后自动保存，只对自己生效。</p>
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
          :checked="enabled"
          aria-label="接收这项提醒"
          type="checkbox"
          :disabled="busy || disabled"
          @change="changeEnabled"
        />
      </label>
      <div class="occasion-reminder-timing">
        <label :for="id" class="occasion-lead-label">提前多久提醒</label>
        <AppSelect :id="id" :model-value="minutes" class="input" :disabled="busy || disabled || !enabled" @change="changeMinutes">
          <option v-for="option in reminderOptions" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </AppSelect>
      </div>
    </div>
    <p v-if="saving" class="occasion-feedback" role="status">正在保存提醒…</p>
    <p v-if="error" class="error-text" role="alert">{{ error }}</p>
    <p v-if="feedback" class="occasion-feedback" role="status">{{ feedback }}</p>
    <p class="occasion-channel-note">仅站内提醒，不发送短信或系统推送。</p>
    <div class="occasion-calendar">
      <h5><CalendarDays :size="16" aria-hidden="true" />也记在个人日历里</h5>
      <p class="occasion-hint">导出后由你选择导入；后续时间地点变更需重新导出。</p>
      <button type="button" class="button button-small" :disabled="busy" @click="calendar">
        <LoaderCircle v-if="busy" :size="16" class="spinner" aria-hidden="true" /><Download
          v-else
          :size="16"
          aria-hidden="true"
        />导出日历文件
      </button>
    </div>
  </section>
</template>
