<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { ArrowLeft, Hourglass } from '@lucide/vue'
import { useRoute } from 'vue-router'
import { useSpaceStore } from '../stores/space'
import CapsuleCollection from '../components/CapsuleCollection.vue'
import '../styles/capsules.css'
const route = useRoute(), space = useSpaceStore()
const circleId = computed(() => { const id = Number(route.query.circle); return Number.isSafeInteger(id) && id > 0 ? id : undefined })
const circle = computed(() => [...space.circles, ...space.archivedCircles].find(c => c.id === circleId.value))
onMounted(() => { if (!space.loaded) void space.load().catch(() => {}) })
</script>
<template>
  <div class="capsule-page">
    <RouterLink v-if="circleId" :to="`/circles/${circleId}`" class="text-link mb-5"><ArrowLeft :size="13" />回到{{ circle?.name ?? '圈子' }}</RouterLink>
    <header class="capsule-page-header"><div><div class="section-kicker">LET TIME KEEP IT</div><h1 class="page-title mt-3">时间胶囊</h1><p class="page-description">有些话，留给未来的某一天。<br />封好此刻的心意，等时间替我们打开。</p><span v-if="circle" class="capsule-scope">{{ circle.name }} · 只展示与你有关的胶囊</span></div><div class="capsule-header-drawing" aria-hidden="true"><span class="capsule-orbit" /><Hourglass :size="50" :stroke-width="1" /><i /><b>SEE YOU THEN</b></div></header>
    <CapsuleCollection :key="circleId ?? 'all'" :circle-id="circleId" :archived="circle?.status === 'ARCHIVED'" />
    <p class="capsule-page-footnote">封存之后，不必惦记。约定的日子，我们会在站内提醒你。</p>
  </div>
</template>
