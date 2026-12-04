<script setup lang="ts" generic="T">
import { computed, nextTick, onMounted, onUpdated, ref, useAttrs, useId, watch } from 'vue'
import FilterSelect from './FilterSelect.vue'

// 保留原生 option 的值类型和 change 事件，展示统一的可触摸选择菜单。
defineOptions({ inheritAttrs: false })
const props = defineProps<{ modelValue?: T; value?: T; disabled?: boolean; modelModifiers?: { number?: boolean } }>()
const emit = defineEmits<{ 'update:modelValue': [value: T]; change: [event: Event] }>()
const attrs = useAttrs(), id = useId()
const source = ref<HTMLSelectElement>()
const label = ref('选择选项')
const items = ref<{ value: string; label: string; disabled: boolean }[]>([])
const selected = ref(''), invalid = ref(false)
const current = computed({
  get: () => props.modelValue === undefined ? props.value : props.modelValue,
  set: value => {
    const number = props.modelModifiers?.number && typeof value === 'string' ? parseFloat(value) : NaN
    emit('update:modelValue', (Number.isNaN(number) ? value : number) as T)
  },
})
const nativeAttrs = computed(() => Object.fromEntries(
  Object.entries(attrs).filter(([key]) => !['class', 'style', 'id', 'aria-label', 'aria-labelledby'].includes(key)),
))
function sync() {
  const select = source.value
  if (!select) return
  const next = [...select.options].map((option, index) => ({
    value: String(index), label: option.textContent?.trim() || '未命名选项', disabled: option.disabled,
  }))
  if (JSON.stringify(next) !== JSON.stringify(items.value)) items.value = next
  const index = String(select.selectedIndex)
  if (selected.value !== index) selected.value = index
  const labelledBy = String(attrs['aria-labelledby'] || '').split(/\s+/).filter(Boolean)
    .map(key => document.getElementById(key)?.textContent || '').join(' ').trim()
  const parent = select.closest('label') || (attrs.id ? document.querySelector<HTMLLabelElement>(`label[for="${String(attrs.id)}"]`) : null)
  const clone = parent?.cloneNode(true) as HTMLElement | undefined
  clone?.querySelectorAll('select, .app-select').forEach(element => element.remove())
  const nextLabel = String(attrs['aria-label'] || labelledBy || clone?.textContent?.trim() || '选择选项')
  if (label.value !== nextLabel) label.value = nextLabel
}
function choose(index: string) {
  const select = source.value
  if (!select || props.disabled || select.matches(':disabled')) return
  const option = select.options[Number(index)]
  if (!option || option.disabled) return
  select.selectedIndex = Number(index)
  invalid.value = false
  select.dispatchEvent(new Event('change', { bubbles: true }))
  void nextTick(sync)
}
function validate() {
  invalid.value = true
  document.getElementById(String(attrs.id || id))?.focus({ preventScroll: true })
}
onMounted(sync)
onUpdated(sync)
watch(() => [props.modelValue, props.value], () => { void nextTick(sync) })
</script>

<template>
  <span class="app-select" :class="attrs.class" :style="attrs.style as any">
    <select ref="source" v-model="current" v-bind="nativeAttrs" :disabled="disabled" hidden aria-hidden="true" aria-label="内部选项数据" tabindex="-1" @change="emit('change', $event)" @invalid.prevent="validate"><slot /></select>
    <FilterSelect :model-value="selected" :label="label" :options="items" :disabled="disabled" label-hidden :trigger-id="String(attrs.id || id)" :required="attrs.required !== undefined && attrs.required !== false" :invalid="invalid" @update:model-value="choose" />
  </span>
</template>
