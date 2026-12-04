<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import { Check, ChevronDown } from '@lucide/vue'
import '../styles/filter-select.css'

const props = withDefaults(
  defineProps<{
    modelValue: string
    label: string
    options: { value: string; label: string; description?: string; disabled?: boolean }[]
    disabled?: boolean
    labelHidden?: boolean
    triggerId?: string
    required?: boolean
    invalid?: boolean
    menuContext?: 'notification-preview'
  }>(),
  { disabled: false },
)
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const id = useId()
const trigger = ref<HTMLButtonElement>(),
  panel = ref<HTMLElement>()
const menuTarget = ref<HTMLElement | string>('body')
const open = ref(false),
  active = ref(0)
const position = ref({
  left: '0px',
  top: '0px',
  bottom: 'auto',
  width: '240px',
  maxHeight: '280px',
})
const selected = computed(() => props.options.find((item) => item.value === props.modelValue))
function enabled(start: number, step: number) {
  for (let index = start; index >= 0 && index < props.options.length; index += step) {
    if (!props.options[index]?.disabled) return index
  }
  return -1
}
function place() {
  if (!open.value || !trigger.value) return
  const rect = trigger.value.getBoundingClientRect()
  const below = Math.max(0, window.innerHeight - rect.bottom - 16)
  const above = Math.max(0, Math.min(rect.top, window.innerHeight - 12) - 16)
  const upward = below < 220 && above > below
  const height = Math.min(310, Math.max(88, upward ? above : below))
  const width = Math.min(Math.max(rect.width, 238), window.innerWidth - 24)
  position.value = {
    left: Math.max(12, Math.min(rect.left, window.innerWidth - width - 12)) + 'px',
    top: upward
      ? 'auto'
      : Math.max(12, Math.min(rect.bottom + 7, window.innerHeight - height - 12)) + 'px',
    bottom: upward ? Math.max(12, window.innerHeight - rect.top + 7) + 'px' : 'auto',
    width: width + 'px',
    maxHeight: height + 'px',
  }
}
function reveal() {
  if (props.disabled) return
  // 弹窗中的菜单留在同一个顶层与焦点范围内，避免被原生 dialog 遮住。
  menuTarget.value = trigger.value?.closest('dialog') ?? 'body'
  const index = props.options.findIndex((item) => item.value === props.modelValue && !item.disabled)
  active.value = index < 0 ? Math.max(0, enabled(0, 1)) : index
  open.value = true
  place()
  void nextTick(scrollActive)
}
function scrollActive() {
  const menu = panel.value
  const option = document.getElementById(id + '-option-' + active.value)
  if (!menu || !option) return
  const bounds = menu.getBoundingClientRect()
  const item = option.getBoundingClientRect()
  // 只滚动选项面板，避免异步加载或键盘操作带动页面。
  if (item.top < bounds.top) menu.scrollTop -= bounds.top - item.top
  else if (item.bottom > bounds.bottom) menu.scrollTop += item.bottom - bounds.bottom
}
watch(
  () => props.options,
  async () => {
    if (!open.value) return
    await nextTick()
    place()
    scrollActive()
  },
)
function choose(index: number) {
  const item = props.options[index]
  if (!item || item.disabled) return
  emit('update:modelValue', item.value)
  open.value = false
  trigger.value?.focus({ preventScroll: true })
}
let typed = '',
  typedTimer: ReturnType<typeof setTimeout> | undefined
function keyboard(event: KeyboardEvent) {
  if (event.key === 'Tab') {
    open.value = false
    return
  }
  if (event.key === 'Escape') {
    if (open.value) {
      event.preventDefault()
      event.stopPropagation()
      open.value = false
    }
    return
  }
  if (['Enter', ' '].includes(event.key)) {
    event.preventDefault()
    if (open.value) choose(active.value)
    else reveal()
    return
  }
  if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
    event.preventDefault()
    if (!open.value) reveal()
    else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const step = event.key === 'ArrowDown' ? 1 : -1
      const next = enabled(active.value + step, step)
      if (next >= 0) active.value = next
    }
    if (event.key === 'Home') active.value = Math.max(0, enabled(0, 1))
    if (event.key === 'End') active.value = Math.max(0, enabled(props.options.length - 1, -1))
    void nextTick(scrollActive)
    return
  }
  if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
    event.preventDefault()
    if (!open.value) reveal()
    clearTimeout(typedTimer)
    typed += event.key.toLocaleLowerCase()
    const index = props.options.findIndex((item) =>
      !item.disabled && item.label.toLocaleLowerCase().startsWith(typed),
    )
    if (index >= 0) active.value = index
    typedTimer = setTimeout(() => {
      typed = ''
    }, 650)
    void nextTick(scrollActive)
  }
}
function outside(event: PointerEvent) {
  const target = event.target as Node
  if (!trigger.value?.contains(target) && !panel.value?.contains(target)) open.value = false
}
watch(open, (value) => {
  if (value) {
    document.addEventListener('pointerdown', outside)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
  } else {
    document.removeEventListener('pointerdown', outside)
    window.removeEventListener('resize', place)
    window.removeEventListener('scroll', place, true)
  }
})
watch(
  () => props.disabled,
  (disabled) => {
    if (disabled) open.value = false
  },
)
onBeforeUnmount(() => {
  clearTimeout(typedTimer)
  document.removeEventListener('pointerdown', outside)
  window.removeEventListener('resize', place)
  window.removeEventListener('scroll', place, true)
})
</script>

<template>
  <div class="field filter-select">
    <div v-if="$slots['label-action']" class="filter-select-label-row">
      <span :id="id + '-label'" class="field-label">{{ label }}</span>
      <slot name="label-action" />
    </div>
    <span v-else :id="id + '-label'" class="field-label" :class="{ 'filter-select-label-hidden': labelHidden }">{{ label }}</span>
    <button
      ref="trigger"
      :id="triggerId"
      type="button"
      role="combobox"
      class="filter-select-trigger"
      :class="{ expanded: open }"
      :disabled="disabled"
      :aria-required="required || undefined"
      :aria-invalid="invalid || undefined"
      :aria-labelledby="id + '-label'"
      :aria-expanded="open"
      aria-haspopup="listbox"
      :aria-controls="id + '-list'"
      :aria-activedescendant="open ? id + '-option-' + active : undefined"
      @click="open ? (open = false) : reveal()"
      @keydown="keyboard"
    >
      <span>{{ selected?.label ?? '请选择' }}</span
      ><ChevronDown :size="16" aria-hidden="true" />
    </button>
    <Teleport :to="menuTarget">
      <div
        v-if="open"
        ref="panel"
        :id="id + '-list'"
        class="filter-select-menu"
        :data-select-owner="triggerId || undefined"
        :data-notification-preview-menu="menuContext === 'notification-preview' ? '' : undefined"
        role="listbox"
        :aria-label="label"
        :style="position"
      >
        <div
          v-for="(item, index) in options"
          :id="id + '-option-' + index"
          :key="item.value"
          role="option"
          :aria-selected="item.value === modelValue"
          :aria-disabled="item.disabled || undefined"
          class="filter-select-option"
          :class="{ active: index === active, selected: item.value === modelValue, disabled: item.disabled }"
          @pointermove="!item.disabled && (active = index)"
          @mousedown.prevent
          @click="choose(index)"
        >
          <div>
            <span>{{ item.label }}</span
            ><small v-if="item.description">{{ item.description }}</small>
          </div>
          <Check v-if="item.value === modelValue" :size="16" aria-hidden="true" />
        </div>
      </div>
    </Teleport>
  </div>
</template>
