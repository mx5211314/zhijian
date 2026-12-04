<script setup lang="ts">
import { useSpaceStore } from '../stores/space'
const space = useSpaceStore()
</script>

<template>
  <section v-if="space.refreshNotice" class="paper-panel p-4 mb-4" aria-label="列表刷新提示">
    <p role="status"><strong>已保存成功</strong></p>
    <p class="mt-1">列表未更新，点击刷新即可查看，无需再次提交。</p>
    <button type="button" class="button list-refresh-action mt-3" :disabled="space.refreshingLists" :aria-busy="space.refreshingLists" @click="space.retryChangedLists">
      {{ space.refreshingLists ? '正在刷新…' : '刷新列表' }}
    </button>
  </section>
</template>

<style scoped>
.list-refresh-action { min-height: 44px; }
</style>
