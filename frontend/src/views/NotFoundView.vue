<script setup lang="ts">
import { ArrowLeft, Leaf } from '@lucide/vue'
</script>
<template>
  <main class="min-h-dvh flex flex-col justify-center items-center p-6 text-center gap-5">
    <Leaf :size="40" class="text-[var(--theme-accent)]" /><span class="section-kicker"
      >404</span
    >
    <h1 class="page-title">好像走到了另一条小路。</h1>
    <p class="page-description">这一页不存在，回到熟悉的地方吧。</p>
    <RouterLink to="/" class="button button-primary"><ArrowLeft :size="14" />回到首页</RouterLink>
  </main>
</template>
