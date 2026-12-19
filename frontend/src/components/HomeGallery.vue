<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
  ArrowRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Image,
  LockKeyhole,
  PenLine,
  UsersRound,
} from '@lucide/vue'
import type { Post } from '../types'
import { relativeDate } from '../lib/format'
import { galleryIndex, galleryPhotos } from '../lib/gallery-content'
import { circleCoverUrl, preferredCircles } from '../lib/circle-appearance'
import { createTouchGesture } from '../lib/touch-gestures'
import { useSpaceStore } from '../stores/space'
import { useHomepageStore } from '../stores/homepage'
import Avatar from './Avatar.vue'
import ResponsiveImage from './ResponsiveImage.vue'

const props = defineProps<{
  posts: Post[]
  loading: boolean
  valid: boolean
  retainEmpty?: boolean
}>()
const space = useSpaceStore(),
  homepage = useHomepageStore()
const selectedId = ref<number>()
// 当前列表是唯一数据来源。筛选或失权时不以旧照片副本继续展示。
const photos = computed(() => galleryPhotos(props.posts, props.valid))
const index = computed(() => galleryIndex(photos.value, selectedId.value))
const featured = computed(() => photos.value[index.value])
const recent = computed(() =>
  props.valid ? props.posts.filter((post) => post.id !== featured.value?.id).slice(0, 2) : [],
)
const circles = computed(() => preferredCircles(space.circles, homepage.favorites).slice(0, 3))
const title = computed(
  () =>
    featured.value?.title.trim() ||
    featured.value?.images[0]?.caption?.trim() ||
    '这一刻，想再看一遍。',
)
watch(
  () => props.valid,
  (valid) => {
    if (!valid) selectedId.value = undefined
  },
  { flush: 'sync' },
)
function step(delta: number) {
  if (photos.value.length)
    selectedId.value =
      photos.value[(index.value + photos.value.length + delta) % photos.value.length]?.id
}
let swiped = false
let swipeTimer: ReturnType<typeof setTimeout> | undefined
const galleryGesture = createTouchGesture({
  axis: 'x',
  threshold: 48,
  canStart: () => photos.value.length > 1,
  canMove: () => photos.value.length > 1,
  onSwipe: (direction) => {
    swiped = true
    clearTimeout(swipeTimer)
    swipeTimer = setTimeout(() => {
      swiped = false
    }, 260)
    step(direction === 1 ? -1 : 1)
  },
})
watch(featured, () => galleryGesture.reset())
onBeforeUnmount(() => {
  clearTimeout(swipeTimer)
  galleryGesture.reset()
})
function openFeatured() {
  if (swiped || !featured.value) return
  space.postId = featured.value.id
}
function onFeatureKeydown(event: KeyboardEvent) {
  if (photos.value.length <= 1 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  if (event.key === 'ArrowLeft') {
    event.preventDefault()
    step(-1)
  } else if (event.key === 'ArrowRight') {
    event.preventDefault()
    step(1)
  }
}
</script>
<template>
  <section
    v-if="loading || (valid && (posts.length || retainEmpty))"
    class="home-gallery"
    aria-label="朋友的日常与照片回顾"
  >
    <article v-if="featured && featured.images[0]" class="home-feature" @keydown="onFeatureKeydown">
      <button
        class="home-feature-photo"
        type="button"
        :aria-label="'打开照片记录：' + title"
        @click="openFeatured"
        @touchstart.passive="galleryGesture.touchstart"
        @touchmove="galleryGesture.touchmove"
        @touchend="galleryGesture.touchend"
        @touchcancel="galleryGesture.touchcancel"
      >
        <ResponsiveImage
          :key="featured.images[0].id"
          :src="featured.images[0].url"
          :alt="featured.images[0].caption || title"
          priority
          fallback="photo"
          retry-on-parent
          sizes="(max-width: 760px) 94vw, 790px"
        />
        <span class="home-feature-number"
          >{{ String(index + 1).padStart(2, '0') }} /
          {{ String(photos.length).padStart(2, '0') }}</span
        >
        <span class="home-feature-copy"
          ><span class="home-feature-context"
            >{{ featured.author.displayName }} ·
            {{ featured.visibility === 'SELF' ? '仅自己可见' : featured.circleName }}</span
          ><strong>{{ title }}</strong
          ><span class="home-feature-arrow"><ArrowUpRight :size="26" /></span
        ></span>
      </button>
      <footer class="home-feature-caption">
        <span
          >{{ relativeDate(featured.createdAt) }} ·
          {{ featured.visibility === 'SELF' ? '仅自己可见' : '圈内可见' }}</span
        >
        <div v-if="photos.length > 1" class="home-feature-controls">
          <button class="icon-button" type="button" aria-label="上一张照片记录" @click="step(-1)">
            <ChevronLeft :size="18" /></button
          ><button class="icon-button" type="button" aria-label="下一张照片记录" @click="step(1)">
            <ChevronRight :size="18" />
          </button>
        </div>
        <button class="text-link" type="button" @click="space.postId = featured.id">
          读读这件小事<ArrowRight :size="16" />
        </button>
      </footer>
    </article>
    <article
      v-else-if="loading"
      class="home-feature home-feature-loading"
      role="status"
      aria-busy="true"
    >
      <span></span>
      <p>正在带来朋友留下的照片…</p>
    </article>
    <article v-else class="home-feature home-feature-empty">
      <Image :size="38" />
      <h2>一张照片，<br />一句只有你们懂的话。</h2>
      <p>有照片的日常，会从这里展开。今天的饭桌、路上的树影，或一个值得留下的瞬间。</p>
      <button class="button button-primary" type="button" @click="space.openComposer()">
        <PenLine :size="18" />留下第一件小事
      </button>
    </article>
    <aside class="home-gallery-index">
      <header>
        <h2>朋友的近况</h2>
        <span>最近留下的</span>
      </header>
      <button
        v-for="post in recent"
        :key="post.id"
        class="home-index-story"
        type="button"
        @click="space.postId = post.id"
      >
        <span class="home-index-copy"
          ><span class="home-index-author"
            ><Avatar :user="post.author" :size="25" />{{ post.author.displayName
            }}<time>{{ relativeDate(post.createdAt) }}</time></span
          ><strong>{{ post.title.trim() || '朋友留下的一件小事' }}</strong
          ><small>{{ post.visibility === 'SELF' ? '仅自己可见' : post.circleName }}</small></span
        >
        <ResponsiveImage
          v-if="post.images[0]"
          :src="post.images[0].url"
          :alt="post.images[0].caption || ''"
          sizes="100px"
          fallback="quiet"
        />
        <ArrowUpRight v-else :size="21" aria-hidden="true" />
      </button>
      <p v-if="!recent.length && !loading" class="home-index-quiet">
        不必很热闹。<br />想起什么时，再来留下一件小事。
      </p>
      <nav class="home-gallery-circles" aria-label="圈子目录">
        <header>
          <h2><UsersRound :size="17" />常来的圈子</h2>
          <RouterLink to="/circles" aria-label="查看全部圈子"
            >全部<ArrowRight :size="15"
          /></RouterLink>
        </header>
        <RouterLink v-for="circle in circles" :key="circle.id" :to="'/circles/' + circle.id"
          ><ResponsiveImage
            :src="circleCoverUrl(circle)"
            :style="{ objectPosition: '50% ' + (circle.coverPosition ?? 50) + '%' }"
            sizes="44px"
            fallback="quiet"
            class="home-circle-thumbnail"
            alt="" /><span class="home-circle-copy"
            ><strong>{{ circle.name }}</strong
            ><small>{{ circle.memberCount }} 位朋友 · {{ circle.postCount }} 件小事</small></span
          ><ArrowUpRight :size="17"
        /></RouterLink>
      </nav>
      <span class="home-gallery-privacy"><LockKeyhole :size="14" />只展示当前有权查看的片段。</span>
    </aside>
  </section>
</template>
