<script setup lang="ts">
import { ArrowUpRight, Image, LockKeyhole, MapPin, MessageCircle, Users } from '@lucide/vue'
import type { Post } from '../types'
import { useSpaceStore } from '../stores/space'
import { markStoryOrigin } from '../lib/browsing-memory'
import Avatar from './Avatar.vue'
import ResponsiveImage from './ResponsiveImage.vue'

const props = defineProps<{ post: Post; priority?: boolean; sourceDate?: string }>()
const space = useSpaceStore()
function openStory() {
  markStoryOrigin(props.post.id, props.sourceDate)
  space.postId = props.post.id
}
</script>

<template>
  <article
    class="memory-story-card"
    :class="{ 'has-photo': post.images.length }"
    :data-post-id="post.id"
  >
    <button
      v-if="post.images.length"
      type="button"
      class="memory-story-photo"
      :aria-label="'打开回忆：' + (post.title || '这段故事')"
      @click="openStory"
    >
      <ResponsiveImage
        fallback="photo" retry-on-parent class="size-full"
        :src="post.images[0]!.url"
        :alt="post.title || '这段回忆的照片'"
        :width="post.images[0]!.width"
        :height="post.images[0]!.height"
        :priority="priority"
        sizes="(max-width: 639px) 85vw, 220px"
      />
      <span v-if="post.images.length > 1" class="memory-story-photo-count"><Image :size="13" />{{ post.images.length }} 张照片</span>
    </button>
    <div class="memory-story-copy">
      <div class="memory-story-eyebrow">
        <span
          ><Users v-if="post.visibility !== 'SELF'" :size="12" /><LockKeyhole v-else :size="12" />{{
            post.circleName || '自己的回忆'
          }}</span
        >
        <span v-if="post.location"><MapPin :size="12" />{{ post.location }}</span>
      </div>
      <h3>
        <button type="button" @click="openStory">
          {{ post.title || '留在这一天的故事' }}
        </button>
      </h3>
      <p class="memory-story-excerpt">{{ post.body }}</p>
      <footer>
        <span class="memory-story-author"
          ><Avatar :user="post.author" :size="24" />{{ post.author.displayName
          }}<small>记下</small></span
        >
        <span v-if="post.commentCount" class="memory-story-comments"
          ><MessageCircle :size="13" />{{ post.commentCount }}</span
        >
        <button
          type="button"
          class="memory-story-open"
          :aria-label="'阅读回忆：' + (post.title || '这段故事')"
          @click="openStory"
        >
          翻开故事<ArrowUpRight :size="15" />
        </button>
      </footer>
    </div>
  </article>
</template>
