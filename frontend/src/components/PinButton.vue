<script setup lang="ts">
import { useOperationFeedback } from '../composables/use-operation-feedback'
const reportFailure = useOperationFeedback()
import { ref } from 'vue'
import { Pin, PinOff } from '@lucide/vue'
import type { Post } from '../types'
import { interactions } from '../lib/circle-interactions'
import { useSpaceStore } from '../stores/space'
const props = defineProps<{ post: Post; showLabel?: boolean }>()
const emit = defineEmits<{ update: [post: Post] }>()
const space = useSpaceStore(),
  busy = ref(false)
async function toggle() {
  const report = reportFailure.capture()
  if (busy.value) return false
  busy.value = true
  try {
    const next = await interactions.pin(props.post.id, props.post.pinPosition == null)
    reportFailure.clear('重试置顶操作')
    emit('update', next)
    await space.changed()
    space.message(next.pinPosition == null ? '已取消置顶' : '已置顶，可在圈子置顶区调整顺序')
  } catch (cause) {
    report(cause, toggle, '重试置顶操作')
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <button
    v-if="post.canPin"
    type="button"
    :class="showLabel ? 'post-more-action' : 'icon-button post-control'"
    :aria-label="post.pinPosition == null ? '置顶记录' : '取消置顶'"
    :aria-pressed="post.pinPosition != null"
    :disabled="busy"
    @click="toggle"
  >
    <Pin v-if="post.pinPosition == null" :size="showLabel ? 14 : 13" aria-hidden="true" /><PinOff
      v-else
      :size="showLabel ? 14 : 13"
      aria-hidden="true"
    /><span v-if="showLabel">{{ post.pinPosition == null ? '置顶记录' : '取消置顶' }}</span>
  </button>
</template>
