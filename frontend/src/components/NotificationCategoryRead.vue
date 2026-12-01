<script setup lang="ts">
import { computed, ref } from 'vue'
import { CheckCheck, LoaderCircle } from '@lucide/vue'
import { useNotificationUnreadStore } from '../stores/notification-unread'
import { errorMessage } from '../lib/api'
import type { NotificationCategory } from '../lib/notification-unread'
const props = defineProps<{ category: NotificationCategory }>()
const unread = useNotificationUnreadStore(), error = ref('')
const opensContent = computed(() => ['responses', 'comments', 'mentions', 'contributions'].includes(props.category))
async function read() {
  if (unread.marking) return
  error.value = ''
  try { await unread.readCategory(props.category) }
  catch (cause) { error.value = errorMessage(cause) }
}
</script>
<template>
  <div class="notification-category-actions">
    <span>{{ unread.counts[category] }} 条未读</span>
    <span v-if="opensContent" class="field-hint">打开具体内容后自动已读</span>
    <button type="button" class="text-link" :disabled="!!unread.marking || !unread.loaded || !unread.counts[category]" @click="read">
      <LoaderCircle v-if="unread.marking === category" :size="14" class="spinner" aria-hidden="true" />
      <CheckCheck v-else :size="14" aria-hidden="true" />
      {{ unread.marking === category ? '正在标记…' : '标记当前分类已读' }}
    </button>
    <button v-if="unread.error" type="button" class="text-link" @click="unread.refresh">重试未读统计</button>
    <p v-if="error" class="error-text" role="alert">{{ error }}</p>
  </div>
</template>
