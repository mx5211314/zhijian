<script setup lang="ts">
import { ref } from 'vue'
import { Eye, EyeOff } from '@lucide/vue'
defineProps<{
  modelValue: string
  label: string
  autocomplete?: string
  placeholder?: string
  minlength?: number
  maxlength?: number
  disabled?: boolean
}>()
defineEmits<{ 'update:modelValue': [value: string] }>()
const visible = ref(false)
</script>
<template>
  <label class="field"
    ><span class="field-label">{{ label }}</span
    ><span class="relative"
      ><input
        class="input !pr-12"
        :aria-label="label"
        :type="visible ? 'text' : 'password'"
        :value="modelValue"
        @input="$emit('update:modelValue', ($event.target as HTMLInputElement).value)"
        :autocomplete="autocomplete ?? 'current-password'"
        :placeholder="placeholder"
        :minlength="minlength"
        :maxlength="maxlength ?? 72"
        :disabled="disabled"
        required /><button
        class="icon-button absolute right-1.5 top-1/2 -translate-y-1/2"
        type="button"
        :aria-label="(visible ? '隐藏' : '显示') + label"
        :aria-pressed="visible"
        @click="visible = !visible"
      >
        <EyeOff v-if="visible" :size="16" /><Eye v-else :size="16" /></button></span
  ></label>
</template>
