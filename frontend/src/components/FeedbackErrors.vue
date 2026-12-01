<script setup lang="ts">
import { computed } from 'vue'
import { CircleAlert, X } from '@lucide/vue'
import { useFeedbackStore } from '../stores/feedback'

const props = withDefaults(defineProps<{ surface?: string }>(), { surface: 'page' })
const feedback = useFeedbackStore()
const failures = computed(() => feedback.failures.filter(item => item.surface === props.surface))
</script>

<template>
  <section v-if="failures.length" class="feedback-errors" aria-label="待处理的操作错误">
    <article v-for="failure in failures" :key="failure.id" class="feedback-error" :data-error-category="failure.category">
      <div class="feedback-error-heading">
        <strong><CircleAlert :size="17" aria-hidden="true" />{{ failure.title }}</strong>
        <button type="button" class="icon-button" :aria-label="'关闭错误提示：' + failure.title" :disabled="failure.actions.some(action => action.busy)" @click="feedback.dismiss(failure.id)"><X :size="17" /></button>
      </div>
      <p role="alert">{{ failure.message }}</p>
      <p class="feedback-error-advice">{{ failure.advice }}</p>
      <div class="feedback-error-actions">
        <button v-for="action in failure.actions" :key="action.id" type="button" class="button button-small" :disabled="action.busy" :aria-busy="action.busy" @click="feedback.retry(failure.id, action.id)">{{ action.busy ? '正在重试…' : action.label }}</button>
        <RouterLink to="/feedback" class="button button-small">反馈这个问题</RouterLink>
      </div>
    </article>
  </section>
</template>

<style scoped>
.feedback-errors { display: grid; gap: 10px; margin-bottom: 16px; }
.feedback-error { padding: 14px 16px; border: 1px solid #d8b6a7; border-radius: 12px; background: #fff8f2; color: #713e30; min-width: 0; overflow-wrap: anywhere; }
.feedback-error-heading { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.feedback-error-heading strong { display: inline-flex; align-items: center; gap: 8px; font-size: 14px; }
.feedback-error p { margin: 6px 0 0; font-size: 13px; white-space: pre-line; line-height: 1.65; }
.feedback-error-advice { color: #68594c; }
.feedback-error-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.feedback-error-actions button { min-height: 44px; }
</style>
