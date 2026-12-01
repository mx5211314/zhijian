<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { ArrowDown, ArrowUp, Pin } from '@lucide/vue'
import { interactions, interactionAccessLost } from '../lib/circle-interactions'
import { errorMessage } from '../lib/api'
import { useSpaceStore } from '../stores/space'
import type { Post } from '../types'
const props = defineProps<{ circleId: number; kind?: string }>()
const space = useSpaceStore(), items = ref<Post[]>([]), busy = ref(false), error = ref('')
let serial = 0
async function load() {
  const request = ++serial; items.value = []; error.value = ''; busy.value = false
  try { const data = await interactions.pins(props.circleId); if (request === serial) items.value = data }
  catch (cause) { if (request === serial) error.value = errorMessage(cause) }
}
watch([() => props.circleId, () => space.refreshKey], () => void load(), { immediate: true })
onBeforeUnmount(() => { serial++ })
async function move(id: number, delta: number) {
  if (busy.value) return
  const index = items.value.findIndex(item => item.id === id), next = [...items.value]
  const other = next[index + delta], current = next[index]
  if (!other || !current) return
  next[index] = other; next[index + delta] = current; busy.value = true; error.value = ''
  const request = serial
  try { const sorted = await interactions.orderPins(props.circleId, next.map(item => item.id)); if (request === serial) { items.value = sorted; space.message('置顶顺序已更新') } }
  catch (cause) { if (request === serial) { error.value = errorMessage(cause); if (interactionAccessLost(cause)) items.value = [] } }
  finally { if (request === serial) busy.value = false }
}
</script>
<template>
  <section v-if="items.some(item => !kind || item.kind === kind) || error" class="circle-pins paper-panel" aria-label="重要记录置顶">
    <h2 class="flex items-center gap-2 text-sm font-medium"><Pin :size="15" />圈子置顶<span class="field-hint">重要的小事，放在前面</span></h2>
    <p v-if="error" class="error-text" role="alert">{{ error }}<button type="button" class="text-link" @click="load">刷新置顶</button></p>
    <ol class="mt-3 space-y-2"><li v-for="(item, index) in items" v-show="!kind || item.kind === kind" :key="item.id" class="pin-row"><span class="pin-number">{{ index + 1 }}</span><button type="button" class="pin-title" @click="space.postId = item.id">{{ item.title || item.body }}<small>{{ item.author.displayName }}</small></button><div v-if="item.canPin" class="flex gap-1"><button class="icon-button" type="button" :aria-label="'上移置顶：' + (item.title || item.body)" :disabled="busy || index === 0" @click="move(item.id, -1)"><ArrowUp :size="14" /></button><button class="icon-button" type="button" :aria-label="'下移置顶：' + (item.title || item.body)" :disabled="busy || index === items.length - 1" @click="move(item.id, 1)"><ArrowDown :size="14" /></button></div></li></ol>
  </section>
</template>
