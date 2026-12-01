<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { ArrowUp } from '@lucide/vue'
import { prefersReducedMotion } from '../lib/reduced-motion'

const visible = ref(false)
let frame = 0
function update() {
  if (frame) return
  frame = requestAnimationFrame(() => {
    frame = 0
    visible.value = window.scrollY > 400
  })
}
function top() {
  window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
}
onMounted(() => {
  window.addEventListener('scroll', update, { passive: true })
  update()
})
onBeforeUnmount(() => {
  window.removeEventListener('scroll', update)
  if (frame) cancelAnimationFrame(frame)
})
</script>

<template>
  <button v-if="visible" type="button" class="page-back-top" aria-label="返回顶部" @click="top">
    <ArrowUp :size="18" /><span>返回顶部</span>
  </button>
</template>
