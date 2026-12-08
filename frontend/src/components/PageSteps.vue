<script setup lang="ts">
withDefaults(
  defineProps<{
    label: string
    steps: readonly string[]
    current: number
  }>(),
  { current: 1 },
)
</script>

<template>
  <nav class="page-steps" :aria-label="label">
    <ol>
      <li
        v-for="(step, index) in steps"
        :key="step"
        :class="{
          'page-step-complete': index + 1 < current,
          'page-step-current': index + 1 === current,
        }"
        :aria-current="index + 1 === current ? 'step' : undefined"
      >
        <span class="page-step-marker" aria-hidden="true">{{ index + 1 < current ? '✓' : index + 1 }}</span>
        <span class="page-step-label">{{ step }}</span>
      </li>
    </ol>
  </nav>
</template>
