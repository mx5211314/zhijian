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
    <rect width="40" height="40" rx="12" fill="#345940" />
    <path
      d="M22.5 14.5a7.5 7.5 0 1 0-5 13"
      stroke="#f8f6ed"
      stroke-width="2.6"
      stroke-linecap="round"
    />
    <path
      d="M17.5 25.5a7.5 7.5 0 1 0 5-13"
      stroke="#d5e4c6"
      stroke-width="2.6"
      stroke-linecap="round"
    />
    <path d="m17 23 6-6" stroke="#f8f6ed" stroke-width="2.6" stroke-linecap="round" />
    <circle cx="29.5" cy="10.5" r="2" fill="#deb894" />
  </svg>
</template>
