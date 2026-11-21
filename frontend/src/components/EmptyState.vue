<script setup lang="ts">
import { Sprout } from '@lucide/vue'
defineProps<{ title: string; text?: string }>()
</script>
<template>
  <div class="empty-state">
    <div class="empty-illustration"><Sprout :size="30" :stroke-width="1.4" /></div>
    <h3>{{ title }}</h3>
    <p v-if="text">{{ text }}</p>
    <slot />
  </div>
</template>
