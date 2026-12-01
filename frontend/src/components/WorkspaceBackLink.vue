<script setup lang="ts">
import { ArrowLeft } from '@lucide/vue'
</script>
<template>
  <RouterLink to="/profile" class="workspace-back-link">
    <ArrowLeft :size="18" aria-hidden="true" />回到我的空间
  </RouterLink>
</template>
