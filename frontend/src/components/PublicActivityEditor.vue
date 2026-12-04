<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import axios from 'axios'
import BaseModal from './BaseModal.vue'
import { useSaveState } from '../composables/use-save-state'
import SaveFeedback from './SaveFeedback.vue'
import {
  socialApi,
  parseSocialTags,
  type PublicActivity,
  type ActivityInput,
} from '../lib/social-api'
import {
  activityInstant,
  activityRequestKey,
  beijingInput,
  validateActivityTime,
} from '../lib/activity-time'
import { errorMessage } from '../lib/api'
const props = defineProps<{ open: boolean; activity?: PublicActivity }>()
const emit = defineEmits<{ close: []; saved: [] }>()
const title = ref(''),
  description = ref(''),
  location = ref(''),
  tags = ref(''),
  start = ref(''),
  end = ref('')
const confirmed = ref(false),
  busy = ref(false),
  conflict = ref(false),
  error = ref('')
const pending = ref<ActivityInput>(),
  requestKey = ref('')
const revision = ref<number>(),
  editingKey = ref<string>()
const snapshot = computed(() =>
  JSON.stringify([
    title.value,
    description.value,
    location.value,
    tags.value,
    start.value,
    end.value,
  ]),
)
watch(snapshot, () => {
  confirmed.value = false
})
function fill(activity?: PublicActivity) {
  title.value = activity?.title ?? ''
  description.value = activity?.description ?? ''
  location.value = activity?.location ?? ''
  tags.value = activity?.tags.join('，') ?? ''
  const tomorrow = beijingInput(Date.now() + 86400000).slice(0, 10)
  start.value = activity ? beijingInput(activity.startsAt) : tomorrow + 'T18:00'
  end.value = activity ? beijingInput(activity.endsAt) : tomorrow + 'T20:00'
  revision.value = activity?.revision
  editingKey.value = activity?.key
  confirmed.value = false
}
watch(
  () => props.open,
  (open) => {
    if (!open || busy.value) return
    if (pending.value) {
      error.value = '上次创建尚未确认，请重试原提交核对结果。'
      return
    }
    fill(props.activity)
    requestKey.value = activityRequestKey()
    error.value = ''
    conflict.value = false
  },
  { immediate: true },
)
async function save() {
  if (busy.value || conflict.value || (!pending.value && !confirmed.value)) return
  error.value = ''
  if (!pending.value) {
    error.value = validateActivityTime(start.value, end.value)
    const startsAt = activityInstant(start.value),
      endsAt = activityInstant(end.value)
    if (error.value || !startsAt || !endsAt) return
    pending.value = {
      title: title.value.trim(),
      description: description.value.trim(),
      location: location.value.trim(),
      tags: parseSocialTags(tags.value),
      startsAt,
      endsAt,
      confirmed: true,
      revision: revision.value,
      requestKey: requestKey.value,
    }
  }
  if (!saveState.start()) return
  busy.value = true
  try {
    if (editingKey.value) await socialApi.editActivity(editingKey.value, pending.value)
    else await socialApi.createActivity(pending.value)
    pending.value = undefined
    saveState.succeed()
    emit('saved')
    emit('close')
  } catch (cause) {
    saveState.fail(cause)
    error.value = errorMessage(cause)
    if (axios.isAxiosError(cause) && cause.response && cause.response.status < 500) {
      pending.value = undefined
      if (cause.response.status === 409) conflict.value = true
    }
  } finally {
    busy.value = false
  }
}
async function reload() {
  if (!editingKey.value || busy.value) return
  busy.value = true
  try {
    const result = await socialApi.activity(editingKey.value)
    if (!result.active) {
      error.value = '活动已经撤回'
      return
    }
    fill(result)
    conflict.value = false
    error.value = ''
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}
const saveState = useSaveState({ snapshot: () => snapshot.value, active: () => props.open,
  identity: () => props.activity?.key, busy, canRetry: () => !conflict.value, retry: save })
async function close() { if (await saveState.confirmClose()) emit('close') }
</script>
<template>
  <BaseModal
    mobile-full-screen
    :open="open"
    :title="activity ? '编辑公开活动' : '发起公开活动'"
    :busy="busy"
    wide
    @close="close"
  >
    <form :aria-busy="busy" @submit.prevent="save">
      <p class="field-hint mb-5 leading-6">
        这是独立的公开活动，标题、说明、时间和填写的地点会进入发现页。请确认相关参与者同意，避免填写私人住址或联系方式。
      </p>
      <fieldset :disabled="busy || !!pending || conflict" class="space-y-4">
        <label class="field"
          ><span class="field-label">活动标题</span
          ><input
            v-model="title"
            class="input"
            maxlength="80"
            required
            placeholder="例如：周末一起拍秋天"
        /></label>
        <label class="field"
          ><span class="field-label">活动说明</span
          ><textarea
            v-model="description"
            class="input !min-h-28"
            maxlength="2000"
            placeholder="说说活动安排，以及适合怎样的朋友参加"
          />
        </label>
        <div class="grid sm:grid-cols-2 gap-4">
          <label class="field"
            ><span class="field-label">开始时间（北京时间）</span
            ><input v-model="start" type="datetime-local" class="input" required /></label
          ><label class="field"
            ><span class="field-label">结束时间（北京时间）</span
            ><input v-model="end" type="datetime-local" class="input" required
          /></label>
        </div>
        <label class="field"
          ><span class="field-label">公开地点（可选）</span
          ><input v-model="location" class="input" maxlength="120" placeholder="例如：城市公园南门"
        /></label>
        <label class="field"
          ><span class="field-label">兴趣标签（最多 5 项）</span
          ><input v-model="tags" class="input" maxlength="124" placeholder="摄影，散步"
        /></label>
        <label class="flex items-start gap-3 text-sm leading-6"
          ><input
            v-model="confirmed"
            type="checkbox"
            class="mt-1.5"
          />我已检查以上信息，确认向发现页公开并用于搜索和推荐</label
        >
      </fieldset>
      <SaveFeedback :state="saveState" />
      <p v-if="error" class="error-text mt-4" role="alert">{{ error }}</p>
      <p v-if="pending && !busy" class="field-hint mt-3">
        提交结果尚未确认，重试会复用原创建编号。
      </p>
      <div class="modal-footer justify-end">
        <button v-if="conflict" type="button" class="button" :disabled="busy" @click="reload">
          重新读取最新活动</button
        ><button
          class="button button-primary"
          :disabled="busy || conflict || (!pending && !confirmed)"
        >
          {{ pending && !busy ? '重试原提交' : saveState.label(activity ? '保存公开活动' : '确认公开活动') }}
        </button>
      </div>
    </form>
  </BaseModal>
</template>
