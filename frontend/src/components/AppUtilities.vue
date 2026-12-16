<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Archive, BookHeart, Bookmark, CheckCheck, CircleHelp, Clock3, Compass, Download, FilePenLine, Heart, Hourglass, MoreHorizontal, ShieldCheck, Trash2 } from '@lucide/vue'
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
      <p class="utilities-group-title">继续记录</p>
      <RouterLink to="/saved"><Bookmark :size="19" aria-hidden="true" /><span>我的收藏</span></RouterLink>
      <RouterLink to="/drafts"><FilePenLine :size="19" aria-hidden="true" /><span>我的草稿</span></RouterLink>
      <RouterLink to="/memories/timeline"><Clock3 :size="19" aria-hidden="true" /><span>回忆时间轴</span></RouterLink>
      <RouterLink to="/memory-books"><BookHeart :size="19" aria-hidden="true" /><span>回顾与回忆册</span></RouterLink>
      <RouterLink to="/capsules"><Hourglass :size="19" aria-hidden="true" /><span>时间胶囊</span></RouterLink>
      <RouterLink to="/relationships"><Heart :size="19" aria-hidden="true" /><span>关系档案</span></RouterLink>
      <p class="utilities-group-title">整理与保管</p>
      <RouterLink to="/circle-todos"><CheckCheck :size="19" aria-hidden="true" /><span>圈子待办中心</span></RouterLink>
      <RouterLink to="/draft-collaborations"><BookHeart :size="19" aria-hidden="true" /><span>共同回忆协作</span></RouterLink>
      <RouterLink to="/data-export"><Download :size="19" aria-hidden="true" /><span>个人数据导出</span></RouterLink>
      <RouterLink to="/data-migration"><Download :size="19" aria-hidden="true" /><span>导入与迁移</span></RouterLink>
      <RouterLink to="/trash"><Trash2 :size="19" aria-hidden="true" /><span>删除回收站</span></RouterLink>
      <RouterLink to="/preservation"><Archive :size="19" aria-hidden="true" /><span>长期保存</span></RouterLink>
      <RouterLink to="/security"><ShieldCheck :size="19" aria-hidden="true" /><span>账号安全</span></RouterLink>
      <RouterLink to="/community-safety"><ShieldCheck :size="19" aria-hidden="true" /><span>社区安全</span></RouterLink>
      <p class="utilities-group-title">发现与偏好</p>
      <RouterLink to="/discover"><Compass :size="19" aria-hidden="true" /><span>发现公开分享</span></RouterLink>
      <RouterLink to="/help"><CircleHelp :size="19" aria-hidden="true" /><span>反馈与帮助</span></RouterLink>
      <AccessibilitySettings />
    </div>
  </details>
</template>
