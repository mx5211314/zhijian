<script setup lang="ts">
import { ref, useId, watch } from 'vue'
import { Expand } from '@lucide/vue'
import ResponsiveImage from './ResponsiveImage.vue'
import type { Media } from '../types'
import { useTextOverflow } from '../composables/use-text-overflow'
const props = defineProps<{ image: Media; label: string; disabled?: boolean; priority?: boolean }>()
defineEmits<{ open: [] }>()
const caption = ref<HTMLElement>(),
  expanded = ref(false),
  captionId = useId()
const overflowing = useTextOverflow(caption, () => [props.image.caption, expanded.value])
watch(
  () => props.image.id,
  () => {
    expanded.value = false
  },
)
</script>
<template>
  <figure class="story-photo">
    <button
      type="button"
      class="story-photo-thumb"
      :data-story-photo-id="image.id"
      :disabled="disabled"
      :aria-label="label"
      :aria-describedby="image.caption?.trim() ? captionId : undefined"
      @click="$emit('open')"
    >
      <ResponsiveImage
        :src="image.url"
        :width="image.width"
        :height="image.height"
        alt=""
        original
        priority
        fallback="photo"
        retry-on-parent
      />
      <span class="album-expand" aria-hidden="true"><Expand :size="13" /></span>
    </button>
    <figcaption v-if="image.caption?.trim()">
      <p
        :id="captionId"
        ref="caption"
        class="story-photo-caption"
        :class="{ 'is-collapsed': !expanded }"
      >
        {{ image.caption }}
      </p>
      <button
        v-if="expanded || overflowing"
        type="button"
        class="text-link story-caption-toggle"
        :aria-label="(expanded ? '收起' : '展开') + label + '的说明'"
        :aria-controls="captionId"
        :aria-expanded="expanded"
        @click="expanded = !expanded"
      >
        {{ expanded ? '收起说明' : '展开说明' }}
      </button>
    </figcaption>
  </figure>
</template>
<style scoped>
.story-photo {
  min-width: 0;
  margin: 0;
  align-self: start;
}
.story-photo-thumb {
  display: block;
}
.story-photo-caption {
  margin: 6px 0 0;
  font-size: max(13px, 0.875rem);
  line-height: 1.65;
  color: var(--theme-ink);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.story-photo-caption.is-collapsed {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
}
.story-caption-toggle {
  min-height: 44px;
}
</style>
