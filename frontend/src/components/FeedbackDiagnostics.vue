<script setup lang="ts">
defineProps<{ pagePath?: string; browserInfo?: string; errorCode?: string; requestId?: string }>()
</script>
<template>
  <dl class="feedback-diagnostics" aria-label="问题诊断信息">
    <div>
      <dt>所在页面</dt>
      <dd>{{ pagePath || '未记录' }}</dd>
    </div>
    <div>
      <dt>浏览器</dt>
      <dd>{{ browserInfo || '未记录' }}</dd>
    </div>
    <div>
      <dt>错误代码</dt>
      <dd>{{ errorCode || '未检测到错误' }}</dd>
    </div>
    <div>
      <dt>错误编号</dt>
      <dd>{{ requestId || '暂无请求编号' }}</dd>
    </div>
  </dl>
</template>
<style scoped>
.feedback-diagnostics {
  margin: 16px 0;
  padding: 14px;
  background: var(--theme-surface-soft);
  border-radius: 12px;
  font-size: 12px;
  line-height: 1.7;
  display: grid;
  gap: 6px;
  min-width: 0;
}
.feedback-diagnostics > div {
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr);
  gap: 10px;
}
.feedback-diagnostics dt {
  color: var(--theme-ink);
}
.feedback-diagnostics dd {
  margin: 0;
  color: var(--theme-ink);
  overflow-wrap: anywhere;
  min-width: 0;
}
</style>
