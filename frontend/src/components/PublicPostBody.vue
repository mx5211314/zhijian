<script setup lang="ts">
import { computed } from 'vue'
import { CalendarDays, MapPin, ArrowUpRight } from '@lucide/vue'
import Avatar from './Avatar.vue'
import type { PublicPost } from '../types'
import { fullDate, safeExternalUrl } from '../lib/format'
const props = defineProps<{ post: PublicPost }>()
const external = computed(() => safeExternalUrl(props.post.linkUrl))
</script>

<template>
  <article class="min-w-0">
    <div class="flex items-center gap-3 mb-6">
      <Avatar :user="post.author" :size="38" />
      <div class="min-w-0">
        <p class="text-sm text-[var(--theme-ink)] wrap-anywhere">{{ post.author.displayName }}</p>
        <p class="field-hint mt-1">发布于 {{ fullDate(post.createdAt) }}</p>
      </div>
    </div>
    <h2 v-if="post.title" class="text-2xl font-medium text-[var(--theme-ink)] mb-4 wrap-anywhere">
      {{ post.title }}
    </h2>
    <p class="text-[15px] leading-8 text-[var(--theme-ink)] whitespace-pre-wrap wrap-anywhere">
      {{ post.body }}
    </p>
    <div
      v-if="post.images.length"
      class="grid gap-3 mt-6"
      :class="{ 'sm:grid-cols-2': post.images.length > 1 }"
    >
      <a
        v-for="(image, index) in post.images"
        :key="image.id"
        :href="image.url"
        target="_blank"
        rel="noopener noreferrer"
        :aria-label="'打开照片 ' + (index + 1)"
        class="rounded-xl overflow-hidden focus-visible:outline-2 focus-visible:outline-offset-4"
      >
        <img
          :src="image.url"
          :alt="(post.title || '分享的日常') + ' · 照片 ' + (index + 1)"
          :width="image.width"
          :height="image.height"
          class="w-full max-h-[550px] object-contain bg-[var(--theme-surface-soft)]"
        />
      </a>
    </div>
    <div class="flex flex-wrap gap-4 text-xs text-[var(--theme-ink)] mt-5 wrap-anywhere">
      <span v-if="post.occurredOn || post.timeLabel" class="flex items-start gap-1.5"
        ><CalendarDays :size="14" class="shrink-0" />发生于
        {{ post.timeLabel || fullDate(post.occurredOn) }}</span
      >
      <span v-if="post.location" class="flex items-start gap-1.5"
        ><MapPin :size="14" class="shrink-0" />{{ post.location }}</span
      >
    </div>
    <a
      v-if="external"
      :href="external"
      target="_blank"
      rel="noopener noreferrer"
      class="text-link mt-5 wrap-anywhere"
      >{{ external }}<ArrowUpRight :size="14" class="shrink-0"
    /></a>
  </article>
</template>
