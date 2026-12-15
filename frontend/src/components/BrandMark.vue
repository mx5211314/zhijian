<script setup lang="ts">
withDefaults(defineProps<{ size?: number; label?: string }>(), {
  size: 40,
  label: '之间 · 共同空间标志',
})
</script>

<template>
  <img
    src="/brand-mark.svg"
    class="brand-symbol"
    :alt="label"
    :width="size"
    :height="size"
    :style="{ width: size + 'px', height: size + 'px', flexShrink: 0 }"
  />
</template>
