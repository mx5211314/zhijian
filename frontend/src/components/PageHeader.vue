<script setup lang="ts">
withDefaults(
  defineProps<{
    eyebrow?: string
    title: string
    titleId?: string
    description?: string
    compact?: boolean
  }>(),
  { compact: false },
)
</script>

<template>
  <header class="page-header-shell" :class="{ 'page-header-compact': compact }">
    <div class="page-header-copy">
      <p v-if="eyebrow" class="page-header-eyebrow">{{ eyebrow }}</p>
      <h1 :id="titleId" class="page-title">{{ title }}</h1>
      <p v-if="description" class="page-description">{{ description }}</p>
    </div>
    <div v-if="$slots.actions" class="page-header-actions">
      <slot name="actions" />
    </div>
  </header>
</template>
