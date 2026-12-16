<script setup lang="ts">
import AppSelect from './AppSelect.vue'
import { computed } from 'vue'
import { SlidersHorizontal, Star } from '@lucide/vue'
import { useSpaceStore } from '../stores/space'
import { useHomepageStore } from '../stores/homepage'

const space = useSpaceStore()
const homepage = useHomepageStore()
const circles = computed(() => [...space.circles, ...space.archivedCircles])
function setCircle(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  homepage.setFilter({ circleId: value ? Number(value) : null })
}
function setKind(event: Event) {
  homepage.setFilter({ kind: (event.target as HTMLSelectElement).value as typeof homepage.preferences.kind })
}
function setDensity(event: Event) {
  homepage.setFilter({ density: (event.target as HTMLSelectElement).value as typeof homepage.preferences.density })
}
</script>

<template>
  <section class="paper-panel home-personalization" aria-label="个性化首页">
    <div class="home-personalization-heading">
      <div><h2><SlidersHorizontal :size="16" />按你的习惯回看</h2></div>
      <span :aria-busy="homepage.loading" v-if="homepage.loading" class="home-save-status" role="status">加载中</span>
      <span v-else-if="homepage.saving" class="home-save-status" role="status">保存中</span>
      <span v-else-if="homepage.notice" class="home-save-status" role="status">{{ homepage.notice }}</span>
    </div>
    <fieldset class="home-preference-grid" :disabled="!homepage.ready" aria-label="首页显示偏好">
      <label class="home-preference-control"><span>查看范围</span><AppSelect :value="homepage.preferences.circleId ?? ''" @change="setCircle"><option value="">全部有权限的圈子</option><option v-for="circle in circles" :key="circle.id" :value="circle.id">{{ circle.name }}</option></AppSelect></label>
      <label class="home-preference-control"><span>首页内容</span><AppSelect :value="homepage.preferences.kind" @change="setKind"><option value="ALL">全部动态</option><option value="NOTE">日常分享</option><option value="MEMORY">共同回忆</option><option value="PHOTOS">照片记录</option></AppSelect></label>
      <label class="home-preference-control"><span>阅读密度</span><AppSelect :value="homepage.preferences.density" @change="setDensity"><option value="COMPACT">紧凑列表</option><option value="LARGE">大图浏览</option></AppSelect></label>
    </fieldset>
    <div class="home-favorite-section"><div><h3><Star :size="14" />常用圈子</h3><span>标记后会优先显示在首页圈子目录</span></div><div v-if="circles.length" class="home-favorite-circles"><button v-for="circle in circles" :key="circle.id" type="button" class="home-favorite-chip" :disabled="!homepage.ready" :aria-pressed="homepage.favorites.has(circle.id)" @click="homepage.toggleFavorite(circle.id)"><Star :size="12" :fill="homepage.favorites.has(circle.id) ? 'currentColor' : 'none'" />{{ circle.name }}</button></div><p v-else class="home-muted">加入圈子后，可以在这里标记常用圈子。</p></div>
    <p v-if="homepage.error" class="home-error" role="alert">{{ homepage.ready ? '偏好暂时无法保存' : '首页偏好暂时无法读取' }}：{{ homepage.error }} <button type="button" class="text-link" @click="homepage.ready ? homepage.scheduleSave() : homepage.load()">重试</button></p>
    <div class="home-recent-section"><div><h3>最近浏览</h3><span>只对你本人可见</span></div><div v-if="homepage.recent.length" class="home-recent-list"><button v-for="post in homepage.recent" :key="post.postId" type="button" class="home-recent-link" @click="space.postId = post.postId"><span class="home-recent-title">{{ post.title || post.snippet || '一条日常记录' }}</span><span>{{ post.circleName || '仅自己可见' }}</span></button></div><p v-else class="home-muted">打开一条有权限查看的记录后，它会出现在这里。</p></div>
  </section>
</template>
