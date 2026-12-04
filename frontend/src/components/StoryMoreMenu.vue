<script setup lang="ts">
import { MoreHorizontal } from '@lucide/vue'
import { useDetailsMenu } from '../composables/use-details-menu'

defineProps<{ label: string }>()
const menu = useDetailsMenu()
</script>
<template>
  <details
    :ref="menu.bind"
    class="post-more-menu story-more-menu"
    @keydown="menu.onKeydown"
    @click="menu.onClick"
  >
    <summary :aria-label="label"><MoreHorizontal :size="17" aria-hidden="true" /><span>更多</span></summary>
    <div class="post-more-panel"><slot /></div>
  </details>
</template>
<style scoped>
.story-more-menu { align-self: flex-start; margin-left: auto; }
.story-more-menu > summary { font-size: 12px; gap: 4px; }
.story-more-menu .post-more-panel { max-width: min(260px, calc(100vw - 64px)); }
</style>
