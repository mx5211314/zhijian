<script setup lang="ts">
import AppSelect from './AppSelect.vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight } from '@lucide/vue'
import { calendarDate, calendarToday, calendarWeeks, monthDate, shiftDate } from '../lib/calendar-date'
import { fullDate } from '../lib/format'

const props = defineProps<{
  modelValue: string
  label: string
  min: string
  max: string
  disabled?: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const id = useId()
const root = ref<HTMLElement>(),
  trigger = ref<HTMLButtonElement>(),
  open = ref(false)
const focused = ref(props.modelValue || props.max)
const month = ref(focused.value.slice(0, 7) + '-01')
const year = computed(() => Number(month.value.slice(0, 4)))
const monthIndex = computed(() => Number(month.value.slice(5, 7)) - 1)
const weeks = computed(() => calendarWeeks(month.value))
const years = computed(() =>
  Array.from(
    { length: Number(props.max.slice(0, 4)) - Number(props.min.slice(0, 4)) + 1 },
    (_, i) => Number(props.max.slice(0, 4)) - i,
  ),
)
const monthLabel = computed(() => `${year.value}年${monthIndex.value + 1}月`)
const today = computed(() => calendarToday())
const todayAllowed = computed(() => allowed(today.value))
const clamp = (value: string) =>
  value < props.min ? props.min : value > props.max ? props.max : value
const allowed = (value: string) => value >= props.min && value <= props.max
const availableMonth = (index: number) => {
  const first = monthDate(year.value, index, 1)
  return first.slice(0, 7) >= props.min.slice(0, 7) && first.slice(0, 7) <= props.max.slice(0, 7)
}
async function focusDay(value: string) {
  focused.value = clamp(value)
  month.value = focused.value.slice(0, 7) + '-01'
  await nextTick()
  root.value?.querySelector<HTMLButtonElement>(`[data-date="${focused.value}"]`)?.focus()
}
async function toggle() {
  if (open.value) return close()
  open.value = true
  await focusDay(calendarDate(props.modelValue) ? props.modelValue : todayAllowed.value ? today.value : props.max)
}
function close(returnFocus = true) {
  open.value = false
  if (returnFocus) trigger.value?.focus()
}
function choose(value: string) {
  if (!allowed(value)) return
  emit('update:modelValue', value)
  close()
}
function turnMonth(delta: number) {
  const day = calendarDate(focused.value)!.getUTCDate()
  void focusDay(monthDate(year.value, monthIndex.value + delta, day))
}
function setYear(event: Event) {
  void focusDay(
    monthDate(
      Number((event.target as HTMLSelectElement).value),
      monthIndex.value,
      calendarDate(focused.value)!.getUTCDate(),
    ),
  )
}
function setMonth(event: Event) {
  void focusDay(
    monthDate(
      year.value,
      Number((event.target as HTMLSelectElement).value),
      calendarDate(focused.value)!.getUTCDate(),
    ),
  )
}
function keyboard(event: KeyboardEvent, value: string) {
  const day = calendarDate(value)!
  const weekday = (day.getUTCDay() + 6) % 7
  let next: string | undefined
  if (event.key === 'ArrowLeft') next = shiftDate(value, -1)
  if (event.key === 'ArrowRight') next = shiftDate(value, 1)
  if (event.key === 'ArrowUp') next = shiftDate(value, -7)
  if (event.key === 'ArrowDown') next = shiftDate(value, 7)
  if (event.key === 'Home') next = shiftDate(value, -weekday)
  if (event.key === 'End') next = shiftDate(value, 6 - weekday)
  if (event.key === 'PageUp' || event.key === 'PageDown')
    next = monthDate(
      day.getUTCFullYear(),
      day.getUTCMonth() + (event.key === 'PageUp' ? -1 : 1) * (event.shiftKey ? 12 : 1),
      day.getUTCDate(),
    )
  if (next) {
    event.preventDefault()
    event.stopPropagation()
    void focusDay(next)
  }
}
function escape(event: KeyboardEvent) {
  if (event.key === 'Escape' && open.value) {
    event.preventDefault()
    event.stopPropagation()
    close()
  }
}
function outside(event: PointerEvent) {
  if (open.value && event.target instanceof Node && !root.value?.contains(event.target) && !ownedMenu(event.target))
    close(false)
}
function ownedMenu(target: Node) {
  const owner = target instanceof Element ? target.closest<HTMLElement>('[data-select-owner]')?.dataset.selectOwner : undefined
  return !!owner && !!root.value?.contains(document.getElementById(owner))
}
function leave(event: FocusEvent) {
  if (event.relatedTarget instanceof Node && !root.value?.contains(event.relatedTarget) && !ownedMenu(event.relatedTarget))
    close(false)
}
onMounted(() => document.addEventListener('pointerdown', outside))
onBeforeUnmount(() => document.removeEventListener('pointerdown', outside))
watch(
  () => props.disabled,
  (disabled) => {
    if (disabled) open.value = false
  },
)
</script>

<template>
  <div ref="root" class="field date-picker" @keydown="escape" @focusout="leave">
    <span :id="id + '-label'" class="field-label">{{ label }}</span>
    <button
      ref="trigger"
      type="button"
      class="input date-picker-trigger"
      :disabled="disabled"
      aria-haspopup="grid"
      :aria-labelledby="id + '-label ' + id + '-value'"
      :aria-expanded="open"
      :aria-controls="open ? id + '-calendar' : undefined"
      @click="toggle"
    >
      <CalendarDays :size="18" aria-hidden="true" /><span :id="id + '-value'">{{
        fullDate(modelValue) || '选择日期'
      }}</span
      ><ChevronDown :size="16" aria-hidden="true" />
    </button>
    <div
      v-if="open"
      :id="id + '-calendar'"
      class="date-picker-calendar"
      role="group"
      :aria-label="label + '选择器'"
    >
      <div class="date-picker-header">
        <button
          type="button"
          class="icon-button"
          aria-label="上个月"
          :disabled="month.slice(0, 7) <= min.slice(0, 7)"
          @click="turnMonth(-1)"
        >
          <ChevronLeft :size="17" />
        </button>
        <div class="date-picker-month">
          <AppSelect :value="year" class="date-picker-select" aria-label="选择年份" @change="setYear">
            <option v-for="option in years" :key="option" :value="option">{{ option }}年</option>
          </AppSelect>
          <AppSelect :value="monthIndex" class="date-picker-select" aria-label="选择月份" @change="setMonth">
            <option
              v-for="option in 12"
              :key="option"
              :value="option - 1"
              :disabled="!availableMonth(option - 1)"
            >
              {{ option }}月
            </option>
          </AppSelect>
        </div>
        <button
          type="button"
          class="icon-button"
          aria-label="下个月"
          :disabled="month.slice(0, 7) >= max.slice(0, 7)"
          @click="turnMonth(1)"
        >
          <ChevronRight :size="17" />
        </button>
      </div>
      <div role="grid" :aria-label="monthLabel" class="date-picker-grid">
        <div role="row" class="date-picker-week">
          <span
            v-for="day in ['一', '二', '三', '四', '五', '六', '日']"
            :key="day"
            role="columnheader"
            >{{ day }}</span
          >
        </div>
        <div v-for="week in weeks" :key="week[0]" role="row" class="date-picker-week">
          <button
            v-for="day in week"
            :key="day"
            type="button"
            role="gridcell"
            :data-date="day"
            :aria-label="fullDate(day)"
            :aria-selected="day === modelValue"
            :aria-current="day === today ? 'date' : undefined"
            :tabindex="day === focused ? 0 : -1"
            :disabled="!allowed(day)"
            :class="{
              selected: day === modelValue,
              adjacent: day.slice(0, 7) !== month.slice(0, 7),
              today: day === today,
            }"
            @keydown="keyboard($event, day)"
            @click="choose(day)"
          >
            {{ Number(day.slice(8)) }}
          </button>
        </div>
      </div>
      <div class="date-picker-footer">
        <span><Check :size="12" />{{ modelValue ? fullDate(modelValue) : '尚未选择' }}</span
        ><button type="button" class="text-link" :disabled="!todayAllowed" @click="choose(today)">今天</button>
      </div>
    </div>
  </div>
</template>
