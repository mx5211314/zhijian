<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { errorMessage } from '../lib/api'
import { footprintsApi, type FootprintReference } from '../lib/footprints'
const props = defineProps<{
  circleId: number
  kind: 'post' | 'activity'
  modelValue: FootprintReference | null
  disabled?: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [value: FootprintReference | null] }>()
const open = ref(false),
  search = ref(''),
  items = ref<FootprintReference[]>([]),
  cursor = ref<number>(),
  loading = ref(false),
  error = ref('')
let serial = 0,
  controller: AbortController | undefined,
  timer: ReturnType<typeof setTimeout> | undefined
async function load(more = false) {
  const request = ++serial
  controller?.abort()
  controller = new AbortController()
  loading.value = true
  error.value = ''
  if (!more) {
    items.value = []
    cursor.value = undefined
  }
  try {
    const result = await footprintsApi.references(
      props.circleId,
      props.kind,
      search.value,
      more ? cursor.value : undefined,
      controller.signal,
    )
    if (request !== serial) return
    items.value = more ? [...items.value, ...result.items] : result.items
    cursor.value = result.nextCursor ?? undefined
  } catch (cause) {
    if (request === serial) error.value = errorMessage(cause)
  } finally {
    if (request === serial) loading.value = false
  }
}
watch(open, (value) => {
  if (value) void load()
})
watch(search, () => {
  clearTimeout(timer)
  timer = setTimeout(() => {
    if (open.value) void load()
  }, 250)
})
onBeforeUnmount(() => {
  serial++
  controller?.abort()
  clearTimeout(timer)
})
function selectReference(item: FootprintReference) {
  emit('update:modelValue', item)
  open.value = false
}
</script>
<template>
  <div class="footprint-reference-picker">
    <div class="footprint-reference-current">
      <span>{{ kind === 'post' ? '关联记录' : '关联聚会' }}</span>
      <button type="button" class="text-link" :disabled="disabled" @click="open = !open">
        {{ modelValue?.title ?? (kind === 'post' ? '选择日常或共同回忆' : '选择小活动') }}
      </button>
      <button
        v-if="modelValue"
        type="button"
        class="text-link"
        :disabled="disabled"
        :aria-label="kind === 'post' ? '取消关联记录' : '取消关联聚会'"
        @click="emit('update:modelValue', null)"
      >
        移除
      </button>
    </div>
    <div v-if="open" class="footprint-reference-results">
      <label class="sr-only" :for="'footprint-reference-' + kind">{{
        kind === 'post' ? '搜索可关联记录' : '搜索可关联聚会'
      }}</label>
      <input
        :id="'footprint-reference-' + kind"
        v-model="search"
        type="search"
        maxlength="100"
        placeholder="按标题搜索"
        :disabled="disabled"
      />
      <button
        v-for="item in items"
        :key="item.id"
        type="button"
        :disabled="disabled"
        @click="selectReference(item)"
      >
        {{ item.title }}
      </button>
      <p :aria-busy="loading" v-if="loading" role="status">正在找可关联的内容…</p>
      <p v-if="!loading && !error && !items.length">
        还没有匹配的{{ kind === 'post' ? '记录' : '聚会' }}
      </p>
      <p v-if="error" class="error-text" role="alert">
        {{ error }}<button type="button" @click="load()">重试</button>
      </p>
      <button v-if="cursor" type="button" :disabled="loading" @click="load(true)">查看更多</button>
    </div>
  </div>
</template>
