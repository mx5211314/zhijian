<script setup lang="ts">
import { onBeforeUnmount, ref, useId, watch } from 'vue'
import { errorMessage } from '../lib/api'
import { fileLibrary, fileAccessLost, type FileReference } from '../lib/file-library'
const props = defineProps<{
  circleId: number
  kind: 'post' | 'activity'
  modelValue: FileReference | null
  disabled?: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [value: FileReference | null]; unavailable: [] }>()
const inputId = useId(),
  open = ref(false),
  search = ref(''),
  items = ref<FileReference[]>([]),
  cursor = ref<number>()
const loading = ref(false),
  error = ref(''),
  retryMore = ref(false)
let serial = 0,
  controller: AbortController | undefined,
  timer: ReturnType<typeof setTimeout> | undefined
async function load(more = false) {
  const request = ++serial
  controller?.abort()
  controller = new AbortController()
  loading.value = true
  error.value = ''
  retryMore.value = more
  if (!more) {
    items.value = []
    cursor.value = undefined
  }
  try {
    const page = await fileLibrary.references(
      props.circleId,
      props.kind,
      search.value,
      more ? cursor.value : undefined,
      controller.signal,
    )
    if (request !== serial) return
    items.value = more
      ? [...new Map([...items.value, ...page.items].map((item) => [item.id, item])).values()]
      : page.items
    cursor.value = page.nextCursor ?? undefined
  } catch (cause) {
    if (request !== serial) return
    error.value = errorMessage(cause)
    if (fileAccessLost(cause)) {
      items.value = []
      cursor.value = undefined
      emit('unavailable')
    }
  } finally {
    if (request === serial) loading.value = false
  }
}
function invalidate() {
  serial++
  controller?.abort()
  clearTimeout(timer)
  items.value = []
  cursor.value = undefined
}
function choose(item: FileReference) {
  emit('update:modelValue', item)
  open.value = false
}
watch(open, (value) => {
  invalidate()
  if (value) void load()
})
watch(search, () => {
  invalidate()
  timer = setTimeout(() => {
    if (open.value) void load()
  }, 250)
})
watch([() => props.circleId, () => props.kind], () => {
  invalidate()
  open.value = false
  search.value = ''
})
onBeforeUnmount(invalidate)
</script>
<template>
  <div class="library-reference">
    <div class="library-reference-current">
      <span class="field-label">{{ kind === 'post' ? '关联记录' : '关联活动' }}</span>
      <button
        type="button"
        class="text-link"
        :disabled="disabled"
        :aria-expanded="open"
        @click="open = !open"
      >
        {{ modelValue?.title ?? (kind === 'post' ? '选择圈内记录' : '选择圈内活动') }}
      </button>
      <button
        v-if="modelValue"
        type="button"
        class="text-link"
        :disabled="disabled"
        :aria-label="kind === 'post' ? '取消关联记录' : '取消关联活动'"
        @click="emit('update:modelValue', null)"
      >
        移除
      </button>
    </div>
    <div v-if="open" class="library-reference-results">
      <label :for="inputId" class="sr-only">{{
        kind === 'post' ? '搜索可关联记录' : '搜索可关联活动'
      }}</label>
      <input
        :id="inputId"
        v-model="search"
        class="input"
        type="search"
        maxlength="100"
        placeholder="输入标题查找"
        :disabled="disabled"
      />
      <button
        v-for="item in items"
        :key="item.id"
        type="button"
        class="library-reference-option"
        :disabled="disabled"
        @click="choose(item)"
      >
        {{ item.title }}
      </button>
      <p :aria-busy="loading" v-if="loading" class="field-hint" role="status">正在查找…</p>
      <p v-if="!loading && !error && !items.length" class="field-hint">
        还没有匹配的{{ kind === 'post' ? '记录' : '活动' }}
      </p>
      <p v-if="error" class="error-text" role="alert">
        {{ error }} <button type="button" class="text-link" @click="load(retryMore)">重试</button>
      </p>
      <button v-if="cursor" type="button" class="text-link" :disabled="loading" @click="load(true)">
        查看更多
      </button>
    </div>
  </div>
</template>
