<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ArrowUpRight, CircleHelp, LayoutGrid, MoreHorizontal } from '@lucide/vue'
import AccessibilitySettings from './AccessibilitySettings.vue'
import AppToolIcon from './AppToolIcon.vue'
import { appToolShortcuts } from '../lib/app-tools'

const route = useRoute()
const menu = ref<HTMLDetailsElement>()
function close() {
  if (!menu.value) return
  // 同时关闭内层设置，下次展开只呈现入口。
  menu.value.querySelectorAll('details[open]').forEach((item) => item.removeAttribute('open'))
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
  if (event.key !== 'Escape' || !menu.value?.open || menu.value.querySelector('details[open]'))
    return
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
    <summary aria-label="更多功能">
      <MoreHorizontal :size="19" aria-hidden="true" /><span>更多</span>
    </summary>
    <div class="app-utilities-panel" aria-label="更多功能入口" @click="navigate">
      <p class="utilities-group-title">常用工具</p>
      <nav class="utilities-shortcuts" aria-label="常用工具">
        <RouterLink v-for="tool in appToolShortcuts" :key="tool.path" :to="tool.path"
          ><AppToolIcon :name="tool.icon" /><span>{{ tool.title }}</span></RouterLink
        >
      </nav>
      <RouterLink to="/tools" class="utilities-all"
        ><LayoutGrid :size="18" aria-hidden="true" /><span>全部工具</span
        ><ArrowUpRight :size="16" aria-hidden="true"
      /></RouterLink>
      <div class="utilities-preferences">
        <RouterLink to="/help"><CircleHelp :size="17" aria-hidden="true" />帮助</RouterLink
        ><AccessibilitySettings />
      </div>
    </div>
  </details>
</template>
