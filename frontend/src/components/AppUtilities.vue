<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Bookmark, CircleHelp, Compass, FilePenLine, MoreHorizontal } from '@lucide/vue'
import AccessibilitySettings from './AccessibilitySettings.vue'

const route = useRoute()
const menu = ref<HTMLDetailsElement>()
function close() {
  if (!menu.value) return
  // 同时关闭内层设置，下次展开只呈现入口。
  menu.value.querySelectorAll('details[open]').forEach(item => item.removeAttribute('open'))
  menu.value.open = false
}
function outside(event: PointerEvent) {
  if (event.target instanceof Node && !menu.value?.contains(event.target)) close()
}
function navigate(event: MouseEvent) {
  if (event.target instanceof Element && event.target.closest('a[href]')) close()
}
function escape(event: KeyboardEvent) {
  // 内层易用设置先处理 Escape，第二次再退出「更多」。
  if (event.key !== 'Escape' || !menu.value?.open || menu.value.querySelector('details[open]')) return
  event.preventDefault()
  event.stopPropagation()
  close()
  menu.value.querySelector('summary')?.focus()
}
watch(() => route.fullPath, close)
onMounted(() => document.addEventListener('pointerdown', outside, true))
onBeforeUnmount(() => document.removeEventListener('pointerdown', outside, true))
</script>

<template>
  <details ref="menu" class="app-utilities" @keydown.capture="escape">
    <summary aria-label="更多功能"><MoreHorizontal :size="19" aria-hidden="true" /><span>更多</span></summary>
    <div class="app-utilities-panel" aria-label="更多功能入口" @click="navigate">
      <RouterLink to="/saved"><Bookmark :size="19" aria-hidden="true" /><span>我的收藏</span></RouterLink>
      <RouterLink to="/drafts"><FilePenLine :size="19" aria-hidden="true" /><span>我的草稿</span></RouterLink>
      <RouterLink to="/discover"><Compass :size="19" aria-hidden="true" /><span>发现公开分享</span></RouterLink>
      <RouterLink to="/help"><CircleHelp :size="19" aria-hidden="true" /><span>反馈与帮助</span></RouterLink>
      <AccessibilitySettings />
    </div>
  </details>
</template>
