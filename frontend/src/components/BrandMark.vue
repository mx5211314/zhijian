<script setup lang="ts">
withDefaults(defineProps<{ size?: number; label?: string }>(), {
  size: 40,
  label: '之间 · 共同空间标志',
})
</script>

<template>
  <svg
    xmlns="http://www.w3.org/2000/svg"
    :width="size"
    :height="size"
    viewBox="0 0 40 40"
    fill="none"
    role="img"
    :aria-label="label"
    focusable="false"
    class="brand-symbol"
    :style="{ width: size + 'px', height: size + 'px', flexShrink: 0 }"
  >
    <rect width="40" height="40" rx="3" fill="#b34332" />
    <path d="M10 30V10h8v20m4 0V10h8v20" stroke="#fff9ef" stroke-width="1.7" />
    <path d="M14 16v8m12-8v8" stroke="#fff9ef" stroke-width="1.7" />
  </svg>
</template>
