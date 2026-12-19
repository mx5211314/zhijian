<script setup lang="ts">
import { LoaderCircle, Undo2 } from '@lucide/vue'
import { useUndoStore } from '../stores/undo'
const undo = useUndoStore()
</script>

<template>
  <aside v-if="undo.items.length" class="undo-notices" aria-label="可撤销的操作">
    <div v-for="item in undo.items" :key="item.id" class="undo-notice">
      <div>
        <p role="status">{{ item.text }}<span class="undo-hint"> · 10 秒内可撤销</span></p>
        <p v-if="item.error" class="undo-error" role="alert">{{ item.error }}，可在期限内重试。</p>
      </div>
      <button type="button" :disabled="item.pending" @click="undo.undo(item.id)">
        <LoaderCircle v-if="item.pending" :size="15" class="spinner" />
        <Undo2 v-else :size="15" />{{ item.pending ? '正在恢复' : '撤销' }}
      </button>
    </div>
  </aside>
</template>

<style scoped>
.undo-notices { position: fixed; z-index: 95; bottom: calc(92px + env(safe-area-inset-bottom)); left: 50%; transform: translateX(-50%); width: min(460px, calc(100vw - 24px)); max-height: 35dvh; overflow-y: auto; display: grid; gap: 8px; }
.undo-notice {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  border: 1px solid var(--theme-line-strong);
  border-radius: 11px;
  padding: 12px 14px;
  background: var(--theme-surface);
  color: var(--theme-ink);
  box-shadow: var(--theme-shadow-raised);
  font-size: 13px;
  overflow-wrap: anywhere;
}
.undo-notice p { margin: 0; }
.undo-hint { font-size: 12px; color: var(--theme-muted); }
.undo-notice button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  gap: 5px;
  min-height: 44px;
  padding: 4px 12px;
  border: 1px solid var(--theme-accent-line);
  border-radius: 7px;
  background: transparent;
  color: var(--theme-accent);
  font-weight: 600;
  transition: background-color 0.15s, border-color 0.15s, transform 0.12s;
}
.undo-notice button:hover:not(:disabled) {
  background: var(--theme-accent-soft);
  border-color: var(--theme-accent);
}
.undo-notice button:active:not(:disabled) {
  transform: scale(0.97);
}
.undo-notice button:disabled { opacity: .65; }
.undo-notice button:focus-visible { outline: 2px solid var(--theme-focus); outline-offset: 3px; }
.undo-error { color: var(--theme-danger); }
</style>
