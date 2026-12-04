<script setup lang="ts">
defineProps<{ title: string; text?: string }>()
</script>
<template>
  <div class="empty-state empty-state-quiet" :class="{ 'empty-state-message': !$slots.default }">
    <h3>{{ title }}</h3>
    <p v-if="text">{{ text }}</p>
    <slot />
  </div>
</template>
