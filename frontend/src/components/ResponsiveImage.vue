<script setup lang="ts">
import { computed } from 'vue'
import { imageSources, imageVariant } from '../lib/image-delivery'
const props = withDefaults(
  defineProps<{
    src: string
    alt: string
    width?: number
    height?: number
    sizes?: string
    priority?: boolean
  }>(),
  { sizes: '(max-width: 639px) 50vw, (max-width: 1023px) 33vw, 320px', priority: false },
)
const sources = computed(() => imageSources(props.src, props.width))
</script>

<template>
  <img
    :src="imageVariant(src)"
    :srcset="sources"
    :sizes="sources ? sizes : undefined"
    :alt="alt"
    :width="width"
    :height="height"
    :loading="priority ? 'eager' : 'lazy'"
    :fetchpriority="priority ? 'high' : 'auto'"
    decoding="async"
  />
</template>
