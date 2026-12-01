<script setup lang="ts">
import FilterSelect from './FilterSelect.vue'
import { recordSortOptions, type RecordSort } from '../lib/record-sorting'
defineProps<{ modelValue: RecordSort }>()
const emit = defineEmits<{ 'update:modelValue': [value: RecordSort] }>()
const options = recordSortOptions.map((option) => ({ ...option }))
</script>

<template>
  <FilterSelect
    class="record-sort"
    label="记录排序"
    :model-value="modelValue"
    :options="options"
    @update:model-value="emit('update:modelValue', $event as RecordSort)"
  />
</template>

<style scoped>
.record-sort {
  width: min(100%, 240px);
  flex-shrink: 1;
  margin-left: auto;
}
.record-sort :deep(.field-label) {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.record-sort :deep(.filter-select-trigger) {
  min-height: 40px;
}
</style>
