<script setup lang="ts">
import { computed, ref } from 'vue'
import { ChevronLeft, ChevronRight, Images, ArrowUpRight, UsersRound } from '@lucide/vue'
import { useSpaceStore } from '../stores/space'
import { useHomepageStore } from '../stores/homepage'
import { preferredCircles, circleCoverUrl } from '../lib/circle-appearance'
import type { Post } from '../types'
import ResponsiveImage from './ResponsiveImage.vue'

const props = defineProps<{ posts: Post[] }>()
const space = useSpaceStore()
const homepage = useHomepageStore()
const circles = computed(() => preferredCircles(space.circles, homepage.favorites).slice(0, 4))
// 仅保存选中记录的编号。刷新、筛选或权限变化后，内容始终由当前列表决定。
const selected = ref<number>()
const photos = computed(() => props.posts.filter(post => post.images.length > 0))
const index = computed(() => Math.max(0, photos.value.findIndex(post => post.id === selected.value)))
const current = computed(() => photos.value[index.value])
function step(delta: number) {
  const count = photos.value.length
  if (count) selected.value = photos.value[(index.value + count + delta) % count]?.id
}
</script>

<template>
  <nav class="home-directory paper-panel" aria-label="圈子目录">
    <div class="home-side-title">
      <h2><UsersRound :size="18" aria-hidden="true" />我的圈子</h2>
      <RouterLink to="/circles" class="home-see-all" aria-label="查看全部圈子">全部<ChevronRight :size="15" aria-hidden="true" /></RouterLink>
    </div>
    <div v-if="circles.length" class="home-directory-list">
      <RouterLink v-for="circle in circles" :key="circle.id" :to="'/circles/' + circle.id" :title="circle.name">
        <ResponsiveImage :src="circleCoverUrl(circle)" sizes="44px" alt="" fallback="quiet" class="home-circle-photo"
          :style="{ objectPosition: '50% ' + (circle.coverPosition ?? 50) + '%' }" />
        <span class="home-circle-text">
          <strong>{{ circle.name }}</strong>
          <small>{{ circle.memberCount }} 位成员 · {{ circle.postCount }} 件小事</small>
        </span>
        <ChevronRight :size="16" aria-hidden="true" />
      </RouterLink>
    </div>
    <button v-else-if="space.loaded && !space.circlesError" class="button" @click="space.createCircleOpen = true">创建第一个圈子</button>
  </nav>
  <section v-if="current && current.images[0]" class="home-photos paper-panel" aria-label="照片回顾">
    <div class="home-side-title">
      <h2><Images :size="18" aria-hidden="true" />照片回顾</h2>
      <div v-if="photos.length > 1" class="home-photo-controls">
        <button type="button" class="icon-button" aria-label="上一张照片记录" @click="step(-1)"><ChevronLeft :size="17" /></button>
        <button type="button" class="icon-button" aria-label="下一张照片记录" @click="step(1)"><ChevronRight :size="17" /></button>
      </div>
    </div>
    <button class="home-photo-link" type="button" @click="space.postId = current.id">
      <ResponsiveImage :key="current.images[0].id" :src="current.images[0].url" :alt="current.images[0].caption || ''" sizes="(max-width: 1023px) 88vw, 288px" fallback="photo" retry-on-parent />
      <span aria-live="polite" aria-atomic="true">
        <span class="sr-only">打开照片记录：</span>
        <strong>{{ current.title?.trim() || current.images[0].caption || '日常照片' }}</strong>
        <small>{{ current.visibility === 'SELF' ? '仅自己可见' : current.circleName }} · {{ current.author.displayName }}</small>
      </span>
      <ArrowUpRight :size="18" aria-hidden="true" />
    </button>
  </section>
  <nav class="home-resources" aria-label="网站信息">
    <RouterLink to="/help">帮助中心</RouterLink><RouterLink to="/privacy">隐私说明</RouterLink><RouterLink to="/terms">使用约定</RouterLink>
  </nav>
</template>
