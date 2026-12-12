<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { ArrowLeft, Hourglass } from '@lucide/vue'
import { useRoute } from 'vue-router'
import { useSpaceStore } from '../stores/space'
import CapsuleCollection from '../components/CapsuleCollection.vue'
import PageHeader from '../components/PageHeader.vue'
import '../styles/capsules.css'
const route = useRoute(), space = useSpaceStore()
const circleId = computed(() => { const id = Number(route.query.circle); return Number.isSafeInteger(id) && id > 0 ? id : undefined })
const circle = computed(() => [...space.circles, ...space.archivedCircles].find(c => c.id === circleId.value))
onMounted(() => { if (!space.loaded) void space.load().catch(() => {}) })
</script>
<template>
  <div class="capsule-page">
    <RouterLink v-if="circleId" :to="`/circles/${circleId}`" class="text-link mb-5"><ArrowLeft :size="13" />回到{{ circle?.name ?? '圈子' }}</RouterLink>
    <PageHeader class="capsule-page-heading" eyebrow="写给未来" title="时间胶囊" description="封好此刻的心意，等约定的日子，再一起打开。">
      <template #actions><span class="capsule-header-symbol" aria-hidden="true"><Hourglass :size="30" :stroke-width="1.2" /></span></template>
    </PageHeader>
    <p v-if="circle" class="capsule-scope">{{ circle.name }} · 只展示与你有关的胶囊</p>
    <CapsuleCollection :key="circleId ?? 'all'" :circle-id="circleId" :archived="circle?.status === 'ARCHIVED'" />
    <p class="capsule-page-footnote">封存之后，不必惦记。约定的日子，我们会在站内提醒你。</p>
  </div>
</template>
