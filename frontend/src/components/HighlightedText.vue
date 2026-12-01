<script setup lang="ts">
import { computed } from 'vue'
import { highlightedParts } from '../lib/content-organization'
const props = defineProps<{ text: string; keyword?: string }>()
const parts = computed(() => highlightedParts(props.text, props.keyword ?? ''))
</script>
<template>
  <template v-for="(part, index) in parts" :key="index"
    ><mark v-if="part.match" class="search-highlight">{{ part.text }}</mark
    ><template v-else>{{ part.text }}</template></template
  >
</template>
