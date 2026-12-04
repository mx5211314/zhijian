<script setup lang="ts">
import AppSelect from './AppSelect.vue'
import { ref, watch } from 'vue'
import { LoaderCircle, Send } from '@lucide/vue'
import BaseModal from './BaseModal.vue'
import { api, errorMessage } from '../lib/api'
import { useSpaceStore } from '../stores/space'
import type { ReportReason } from '../types'

const space = useSpaceStore()
const reason = ref<ReportReason>('OTHER')
const details = ref('')
const busy = ref(false)
const error = ref('')
watch(
  () => space.safetyReport,
  () => {
    reason.value = 'OTHER'
    details.value = ''
    error.value = ''
  },
)

async function submit() {
  const target = space.safetyReport
  if (!target || busy.value) return
  busy.value = true
  error.value = ''
  try {
    if ('publicToken' in target)
      await api.reportPublic(target.publicToken, reason.value, details.value)
    else await api.report(target.targetType, target.targetId, reason.value, details.value)
    space.safetyReport = undefined
    space.message('已收到你的举报；对方看不到举报人信息。')
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <BaseModal
    :open="!!space.safetyReport"
    title="告诉我们哪里需要留意"
    :busy="busy"
    @close="space.safetyReport = undefined"
  >
    <form :aria-busy="busy" class="space-y-5" @submit.prevent="submit">
      <p class="field-hint">举报只会进入授权审核流程，对方看不到你的身份或说明。</p>
      <label class="field">
        <span class="field-label">举报原因</span>
        <AppSelect v-model="reason" class="input">
          <option value="SPAM">垃圾或误导内容</option>
          <option value="HARASSMENT">骚扰或攻击</option>
          <option value="PRIVACY">侵犯隐私或未经同意分享</option>
          <option value="OTHER">其他需要留意的情况</option>
        </AppSelect>
      </label>
      <label class="field">
        <span class="field-label">补充说明（可选）</span>
        <textarea
          v-model="details"
          class="input !min-h-28"
          maxlength="1000"
          placeholder="描述具体情况，最多 1000 字。请不要填写与处理无关的敏感信息。"
        />
      </label>
      <p v-if="error" class="error-text" role="alert">{{ error }}</p>
      <div class="modal-footer !justify-end">
        <button class="button button-primary" type="submit" :disabled="busy">
          <LoaderCircle v-if="busy" class="spinner" :size="14" />
          <Send v-else :size="13" />提交举报
        </button>
      </div>
    </form>
  </BaseModal>
</template>
