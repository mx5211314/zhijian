<script setup lang="ts">
import type { usePublishPreflight } from '../composables/use-publish-preflight'
defineProps<{ review: ReturnType<typeof usePublishPreflight>; editing: boolean }>()
defineEmits<{ private: [] }>()
</script>
<template>
  <section
    v-if="
      review.open.value &&
      (review.error.value || review.blockers.value.length || review.needsAudience.value)
    "
    class="paper-panel p-4 space-y-3 min-w-0"
    aria-label="发布前检查"
    :aria-busy="review.checking.value"
    aria-live="polite"
  >
    <h3 class="font-semibold">{{ editing ? '保存前检查' : '发布前检查' }}</h3>
    <p class="font-medium break-words">
      {{ editing ? '保存范围' : '发布后' }}：{{ review.audience.value }}
    </p>
    <p v-if="review.checking.value" role="status">正在检查账号、范围和照片…</p>
    <p v-else-if="!review.current.value && !review.error.value" class="field-hint">
      内容或范围已变化，请重新检查。
    </p>
    <ul
      v-if="review.blockers.value.length"
      class="list-disc pl-5 space-y-1 error-text"
      role="alert"
    >
      <li v-for="problem in review.blockers.value" :key="problem">{{ problem }}</li>
    </ul>
    <p v-if="review.error.value" class="error-text" role="alert">{{ review.error.value }}</p>
    <template v-if="review.current.value && !review.checking.value">
      <p v-if="!review.blockers.value.length" class="field-hint">
        圈子、正文和图片检查通过；没有正在上传或超出限制的图片。
      </p>
      <label v-if="review.needsAudience.value && !editing" class="flex items-start gap-2">
        <input v-model="review.acceptedAudience.value" type="checkbox" class="mt-1" />
        我确认{{ review.audience.value }}，这条记录不是仅自己可见。
      </label>
      <label v-else-if="review.needsAudience.value" class="flex items-start gap-2">
        <input v-model="review.acceptedAudience.value" type="checkbox" class="mt-1" />
        我确认修改后仍为{{ review.audience.value }}。
      </label>
    </template>
    <button
      v-if="review.needsAudience.value && !editing"
      type="button"
      class="button button-small"
      @click="$emit('private')"
    >
      改为仅自己可见
    </button>
    <button
      v-if="!review.current.value || review.error.value"
      type="button"
      class="button button-small"
      :disabled="review.checking.value"
      @click="review.review"
    >
      重新检查
    </button>
    <p class="field-hint">
      需要继续整理时可返回编辑或保存草稿。
    </p>
  </section>
</template>
