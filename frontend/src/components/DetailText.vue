<script setup lang="ts">
import { computed, watch } from 'vue'
import { detailTextPreview } from '../lib/post-detail'

const props = withDefaults(defineProps<{ text: string; id: string; label: string; forceExpanded?: boolean }>(), { forceExpanded: false })
const expanded = defineModel<boolean>('expanded', { default: false })
const preview = computed(() => detailTextPreview(props.text))
watch(() => props.forceExpanded, value => { if (value) expanded.value = true }, { immediate: true })
</script>
<template>
  <div class="detail-copy">
    <p :id="id" class="post-text">{{ expanded ? text : preview.text }}</p>
    <button v-if="preview.truncated" type="button" class="text-link detail-copy-toggle" :aria-label="(expanded ? '收起' : '展开') + label" :aria-controls="id" :aria-expanded="expanded" @click="expanded = !expanded">
      {{ expanded ? '收起' : '展开全文' }}
    </button>
  </div>
</template>
