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
.undo-notice { display: flex; align-items: center; justify-content: space-between; gap: 12px; border: 1px solid #d4dece; border-radius: 11px; padding: 12px 14px; background: #fffef6; color: #345940; box-shadow: 0 6px 24px #27432220; font-size: 13px; overflow-wrap: anywhere; }
.undo-notice p { margin: 0; }
.undo-hint { font-size: 11px; color: #686f5b; }
.undo-notice button { display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; gap: 5px; min-height: 44px; padding: 4px 10px; border: 1px solid currentColor; border-radius: 7px; font-weight: 600; }
.undo-notice button:disabled { opacity: .65; }
.undo-notice button:focus-visible { outline: 2px solid #345940; outline-offset: 3px; }
.undo-error { color: #984d38; }
</style>
