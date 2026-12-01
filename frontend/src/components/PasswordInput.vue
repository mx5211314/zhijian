<script setup lang="ts">
import { ref, useId } from 'vue'
import { Eye, EyeOff } from '@lucide/vue'
defineProps<{
  modelValue: string
  label: string
  autocomplete?: string
  placeholder?: string
  minlength?: number
  maxlength?: number
  disabled?: boolean
  error?: string
}>()
defineEmits<{ 'update:modelValue': [value: string] }>()
const visible = ref(false)
const input = ref<HTMLInputElement>()
const field = ref<HTMLLabelElement>()
const errorId = useId()
defineExpose({
  focus() {
    input.value?.focus({ preventScroll: true })
    field.value?.scrollIntoView({ block: 'center' })
  },
})
</script>
<template>
  <label ref="field" class="field"
    ><span class="field-label">{{ label }}</span
    ><span class="relative"
      ><input
        ref="input"
        class="input !pr-12"
        :aria-label="label"
        :aria-invalid="error ? true : undefined"
        :aria-describedby="error ? errorId : undefined"
        :type="visible ? 'text' : 'password'"
        :value="modelValue"
        @input="$emit('update:modelValue', ($event.target as HTMLInputElement).value)"
        :autocomplete="autocomplete ?? 'current-password'"
        :placeholder="placeholder"
        :minlength="minlength"
        :maxlength="maxlength ?? 72"
        :disabled="disabled"
        required /><button
        class="icon-button !size-10 absolute right-1 top-1/2 -translate-y-1/2"
        type="button"
        :aria-label="(visible ? '隐藏' : '显示') + label"
        :aria-pressed="visible"
        :disabled="disabled"
        @click="visible = !visible"
      >
        <EyeOff v-if="visible" :size="16" /><Eye v-else :size="16" /></button></span
    ><span v-if="error" :id="errorId" class="field-error" role="alert">{{ error }}</span></label
  >
</template>
