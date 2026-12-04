<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import axios from 'axios'
import BaseModal from './BaseModal.vue'
import { useSaveState } from '../composables/use-save-state'
import SaveFeedback from './SaveFeedback.vue'
import DatePicker from './DatePicker.vue'
import { CalendarDays, Repeat2 } from '@lucide/vue'
import { api, errorMessage } from '../lib/api'
import { activityRequestKey, beijingInput } from '../lib/activity-time'
import { useConfirmationStore } from '../stores/confirmation'
import type { AnniversaryInput, CircleAnniversary } from '../types'
const props = defineProps<{ open: boolean; circleId: number; item?: CircleAnniversary }>()
const emit = defineEmits<{ close: []; saved: [item: CircleAnniversary] }>()
const confirmation = useConfirmationStore()
const title = ref(''),
  description = ref(''),
  date = ref(''),
  revision = ref(0),
  key = ref(''),
  baseline = ref('')
const busy = ref(false),
  error = ref(''),
  conflict = ref(false)
const pending = ref<AnniversaryInput & { requestKey: string }>()
let serial = 0,
  pendingCircle: number | undefined
const snapshot = computed(() => JSON.stringify([title.value, description.value, date.value]))
function fill(item?: CircleAnniversary) {
  title.value = item?.title ?? ''
  description.value = item?.description ?? ''
  date.value = item?.occurredOn ?? beijingInput(Date.now()).slice(0, 10)
  revision.value = item?.revision ?? 0
  baseline.value = snapshot.value
}
watch(
  [() => props.open, () => props.circleId],
  ([open]) => {
    serial++
    busy.value = false
    error.value = ''
    conflict.value = false
    if (!open) return
    if (!props.item && pending.value && pendingCircle === props.circleId) {
      error.value = '上次提交还没确认，可以重试原提交核对。'
      return
    }
    fill(props.item)
    key.value = activityRequestKey()
    pending.value = undefined
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  serial++
})
async function save() {
  if (busy.value || conflict.value) return
  if (!title.value.trim() || !date.value) {
    error.value = '请填写纪念日名称和原始日期。'
    return
  }
  const data: AnniversaryInput = {
    title: title.value.trim(),
    description: description.value.trim(),
    occurredOn: date.value,
  }
  const request = serial
  if (!saveState.start()) return
  busy.value = true
  error.value = ''
  try {
    let saved: CircleAnniversary
    if (props.item)
      saved = await api.editAnniversary(props.circleId, props.item.id, {
        ...data,
        revision: revision.value,
      })
    else {
      pending.value ??= { ...data, requestKey: key.value }
      pendingCircle = props.circleId
      saved = await api.createAnniversary(props.circleId, pending.value)
    }
    if (request !== serial) return
    saveState.succeed()
    pending.value = undefined
    baseline.value = snapshot.value
    emit('saved', saved)
  } catch (cause) {
    if (request !== serial) return
    saveState.fail(cause)
    error.value = errorMessage(cause)
    if (axios.isAxiosError(cause) && cause.response && cause.response.status < 500) {
      pending.value = undefined
      conflict.value = cause.response.status === 409 && !!props.item
    }
    if (pending.value) error.value += ' 提交结果还没确认，请重试原提交。'
  } finally {
    if (request === serial) busy.value = false
  }
}
async function reload() {
  if (!props.item || busy.value) return
  const request = serial
  if (
    !(await confirmation.ask({
      title: '读取最新纪念日？',
      message: '这次未保存的修改会被最新内容替换。',
      confirmLabel: '读取最新',
      cancelLabel: '继续编辑',
    }))
  )
    return
  if (request !== serial || !props.item) return
  busy.value = true
  try {
    const item = await api.anniversary(props.circleId, props.item.id)
    if (request !== serial) return
    if (!item.canManage) {
      error.value = '当前无法编辑这个纪念日。'
      return
    }
    fill(item)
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
  if (
    (pending.value || snapshot.value !== baseline.value) &&
    !(await confirmation.ask({
      title: pending.value ? '返回纪念日列表？' : '放弃这次编辑？',
      message: pending.value
        ? '请求可能已保存，返回后先刷新列表；再次打开仍可核对原提交。'
        : '尚未保存的纪念日内容会丢失。',
      confirmLabel: '返回列表',
      cancelLabel: '继续编辑',
    }))
  )
    return
  if (request === serial) emit('close')
}
const saveState = useSaveState({ snapshot: () => snapshot.value, active: () => props.open,
  identity: () => props.circleId, busy, canRetry: () => !conflict.value, retry: save })
</script>
<template>
  <BaseModal
    mobile-full-screen
    :open="open"
    :title="item ? '编辑纪念日' : '记住一个日子'"
    :busy="busy"
    class="anniversary-editor"
    @close="close"
  >
    <form :aria-busy="busy" class="activity-form occasion-editor-form" @submit.prevent="save">
      <p class="activity-private">认识的那天、一起旅行的那天，都可以留在圈子里。</p>
      <fieldset class="activity-fields" :disabled="busy || !!pending">
        <label class="field"
          ><span class="field-label">纪念日名称</span
          ><input
            v-model="title"
            class="input"
            required
            maxlength="80"
            placeholder="例如：第一次一起去海边"
        /></label>
        <div class="occasion-date-field">
          <div class="occasion-field-heading">
            <CalendarDays :size="17" aria-hidden="true" /><strong>从哪一天开始</strong>
          </div>
          <DatePicker
            v-model="date"
            label="最初的日期"
            min="1000-01-01"
            max="2100-12-31"
            :disabled="busy || !!pending"
          />
          <p class="occasion-hint">选择第一次发生的日期，周年数会自动计算。</p>
        </div>
        <label class="field"
          ><span class="field-label">关于这一天 <span class="activity-optional">选填</span></span
          ><textarea
            v-model="description"
            class="input"
            rows="3"
            maxlength="2000"
            placeholder="留一句只有你们懂的话。"
          />
        </label>
        <div class="occasion-repeat-note">
          <Repeat2 :size="17" aria-hidden="true" />
          <p>
            每年重复纪念，每位圈友自行设置提醒。<span>2 月 29 日在非闰年按 2 月 28 日纪念。</span>
          </p>
        </div>
      </fieldset>
      <SaveFeedback :state="saveState" />
      <p v-if="error" class="error-text" role="alert">{{ error }}</p>
      <button v-if="conflict" type="button" class="button" :disabled="busy" @click="reload">
        读取最新纪念日
      </button>
      <footer class="modal-footer">
        <button type="button" class="button" :disabled="busy" @click="close">返回列表</button
        ><button type="submit" class="button button-primary" :disabled="busy || conflict">
          {{ saveState.label(pending ? '重试原提交' : item ? '保存修改' : '保存纪念日') }}
        </button>
      </footer>
    </form>
  </BaseModal>
</template>
