<script setup lang="ts">
import type { Component } from 'vue'
defineProps<{
  modelValue: string
  label: string
  items: { value: string; label: string; icon?: Component }[]
}>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
</script>

<template>
  <div class="content-tabs" role="group" :aria-label="label">
    <button
      v-for="item in items"
      :key="item.value"
      type="button"
      class="content-tab"
      :class="{ selected: modelValue === item.value }"
      :aria-pressed="modelValue === item.value"
      @click="emit('update:modelValue', item.value)"
    >
      <component :is="item.icon" v-if="item.icon" :size="14" aria-hidden="true" />{{ item.label }}
    </button>
  </div>
</template>

<style scoped>
.content-tabs {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  min-width: 0;
  gap: 4px 20px;
}
#app .content-tabs > .content-tab {
  position: relative;
  display: inline-flex;
  justify-content: center;
  align-items: center;
  gap: 5px;
  min-width: 44px;
  min-height: 44px;
  max-width: 100%;
  padding: 8px 4px 12px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  box-shadow: none;
  color: var(--visual-muted);
  font-family: var(--font-sans);
  font-size: var(--ui-control-size);
  font-weight: 500;
  line-height: 1.5;
  white-space: nowrap;
  cursor: pointer;
}
#app .content-tab:hover,
#app .content-tab.selected {
  color: var(--visual-evergreen);
}
#app .content-tab.selected {
  font-weight: 600;
}
.content-tab.selected::after {
  content: '';
  position: absolute;
  left: 50%;
  bottom: 3px;
  width: 20px;
  height: 2px;
  background: currentColor;
  border-radius: 2px;
  transform: translateX(-50%);
}
#app .content-tab:focus-visible {
  outline: 2px solid var(--visual-evergreen);
  outline-offset: 2px;
}
:root[data-accessibility-high-contrast] #app .content-tab {
  color: var(--theme-ink);
}
:root[data-accessibility-high-contrast] #app .content-tab.selected {
  color: var(--theme-accent);
}
:root[data-accessibility-large-text] .content-tabs {
  gap: 8px 16px;
}
@media (max-width: 400px) {
  .content-tabs {
    gap: 4px 10px;
  }
}
@media (forced-colors: active) {
  .content-tab.selected::after {
    background: CanvasText;
    forced-color-adjust: none;
  }
}
</style>
