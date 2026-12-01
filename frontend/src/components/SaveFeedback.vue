<script setup lang="ts">
import type { SaveState } from '../composables/use-save-state'
defineProps<{ state: SaveState }>()
</script>

<template>
  <div class="space-y-2" aria-live="polite" aria-atomic="true">
    <p v-if="state.status.value !== 'idle'" class="field-hint" role="status">
      {{ state.label() }}{{ state.status.value === 'failed' ? '，填写内容仍然保留，请检查后重试。' : '' }}
    </p>
    <div v-if="state.retryAvailable.value" class="paper-panel p-3 space-y-2" role="status">
      <p class="field-hint">网络已恢复，是否重试保存？</p>
      <div class="flex flex-wrap gap-2">
        <button type="button" class="button button-small" :disabled="state.saving.value" @click="state.retry">重试保存</button>
        <button type="button" class="text-link" :disabled="state.saving.value" @click="state.dismissRetry">暂不重试</button>
      </div>
    </div>
  </div>
</template>
