<script setup lang="ts">
import { Leaf } from '@lucide/vue'
import ResponsiveImage from './ResponsiveImage.vue'
import AccessibilitySettings from './AccessibilitySettings.vue'
</script>
<template>
  <div class="login-layout">
    <section class="login-cover">
      <ResponsiveImage class="login-cover-photo" src="/images/mountain.jpg" alt="宁静的山间湖泊" sizes="(max-width: 767px) 100vw, 50vw" priority /><RouterLink
        to="/"
        class="login-brand"
        ><img
          class="brand-symbol"
          src="/brand-mark.svg"
          alt="之间 · 共同空间标志"
          width="44"
          height="44"
          style="width: 44px; height: 44px"
        /><span
          ><span class="block text-[25px] tracking-[5px]">之间</span
          ><span class="block text-[11px] tracking-[2px] text-white/80">BETWEEN US</span></span
        ></RouterLink
      >
      <div class="auth-cover-story my-10">
        <div class="text-[11px] tracking-[3px] text-white/85 mb-5">A PLACE FOR OUR STORIES</div>
        <h2 class="font-serif text-[38px] leading-[1.8] max-sm:text-[25px]">
          世界很大，<br />我们的小事也很重要。
        </h2>
        <p class="text-[12px] text-white/85 mt-6 leading-8">
          一些朋友，几个小圈子。<br />把值得记住的日子，慢慢留在这里。
        </p>
      </div>
      <p class="auth-cover-caption text-[11px] text-white/85 flex gap-2 items-center">
        <Leaf :size="12" />从熟悉的人开始，让故事慢慢发生。
      </p>
    </section>
    <main id="main-content" tabindex="-1" class="login-panel">
      <div class="login-form">
        <div class="auth-accessibility"><AccessibilitySettings /></div>
        <slot />
        <nav aria-label="使用与隐私" class="flex justify-center flex-wrap gap-5 mt-6 text-xs">
          <RouterLink to="/privacy" class="text-link min-h-11">隐私说明</RouterLink
          ><RouterLink to="/terms" class="text-link min-h-11">使用约定</RouterLink>
          <RouterLink to="/help" class="text-link min-h-11">帮助中心</RouterLink>
        </nav>
      </div>
    </main>
  </div>
</template>
