<script setup lang="ts">
import { ref, watch } from 'vue'
import BaseModal from './BaseModal.vue'

const props = defineProps<{
  open: boolean
  title: string
  description: string
  busy?: boolean
}>()
const emit = defineEmits<{
  cancel: []
  submit: [reason: string]
}>()
const reason = ref('')
watch(() => props.open, (open) => { if (open) reason.value = '' })
</script>

<template>
  <BaseModal :open="open" :title="title" :busy="busy" @close="emit('cancel')">
    <form :aria-busy="busy" class="space-y-4 mt-3" @submit.prevent="emit('submit', reason.trim())">
      <p class="field-hint">{{ description }}</p>
      <label class="field">
        <span class="field-label">操作原因 <span class="field-hint">（必填，最多 200 字）</span></span>
        <textarea v-model="reason" class="input !min-h-24" maxlength="200" required minlength="1"
          placeholder="请说明本次成员操作的原因" :disabled="busy" />
      </label>
      <div class="flex justify-end gap-3">
        <button type="button" class="button" :disabled="busy" @click="emit('cancel')">取消</button>
        <button type="submit" class="button button-primary" :disabled="busy || !reason.trim()">确认操作</button>
      </div>
    </form>
  </BaseModal>
</template>
