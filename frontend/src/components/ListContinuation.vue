<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = withDefaults(defineProps<{ enabled: boolean; loading: boolean; label?: string; automatic?: boolean }>(), { label: '加载更多', automatic: false })
const emit = defineEmits<{ more: [] }>()
const sentinel = ref<HTMLElement>()
let observer: IntersectionObserver | undefined
let frame = 0
function check() {
  if (typeof window === 'undefined' || frame || !window.requestAnimationFrame) return
  frame = window.requestAnimationFrame(() => {
    frame = 0
    const bounds = sentinel.value?.getBoundingClientRect()
    if (props.enabled && !props.loading && bounds && bounds.top <= window.innerHeight + 640 && bounds.bottom >= 0)
      emit('more')
  })
}
onMounted(() => {
  if (typeof window === 'undefined') return
  if (typeof IntersectionObserver !== 'undefined') {
    observer = new IntersectionObserver(check, { rootMargin: '640px 0px' })
    if (sentinel.value) observer.observe(sentinel.value)
  }
  window.addEventListener('scroll', check, { passive: true })
  window.addEventListener('resize', check)
  check()
})
watch(() => [props.enabled, props.loading], check, { flush: 'post' })
onBeforeUnmount(() => {
  observer?.disconnect()
  if (typeof window === 'undefined') return
  window.removeEventListener('scroll', check)
  window.removeEventListener('resize', check)
  if (frame) window.cancelAnimationFrame(frame)
})
</script>

<template>
  <div ref="sentinel" class="mt-4" :class="{ 'automatic-continuation': automatic }" :aria-busy="loading">
    <p :aria-busy="loading" v-if="loading" role="status" class="sr-only">正在加载更多记录…</p>
    <p v-if="automatic && (enabled || loading)" class="field-hint text-center py-3" role="status">{{ loading ? '正在读取更多公告…' : '继续下滑，自动读取更多公告' }}</p>
    <button v-else-if="!automatic && (enabled || loading)" type="button" class="button w-full" :aria-busy="loading" :disabled="loading || !enabled" @click="emit('more')">
      {{ loading ? '正在加载…' : label }}
    </button>
  </div>
</template>
