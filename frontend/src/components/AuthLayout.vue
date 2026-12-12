<script setup lang="ts">
import ResponsiveImage from './ResponsiveImage.vue'
import BrandMark from './BrandMark.vue'
import AccessibilitySettings from './AccessibilitySettings.vue'
</script>
<template>
  <div class="login-layout">
    <section class="login-cover">
      <ResponsiveImage
        class="login-cover-photo"
        src="/images/coast.jpg"
        alt="沿着远山延伸的海岸"
        sizes="(max-width: 767px) 100vw, 50vw"
        priority
        fallback="quiet"
      /><RouterLink to="/" class="login-brand"
        ><BrandMark :size="44" /><span
          ><span class="block text-[25px] tracking-[5px]">之间</span
          ><span class="block text-[11px] tracking-[2px] text-white/80">BETWEEN US</span></span
        ></RouterLink
      >
      <div class="auth-cover-story">
        <span class="auth-cover-kicker">一本我们共同写的生活刊物</span>
        <h2>你我之间，<br />有好多页日常。</h2>
        <p>给熟悉的人，留一个地方。<br />把平常日子，过成值得回翻的故事。</p>
      </div>
      <div class="auth-cover-caption">
        <span>小事长存。</span><span lang="en">LIFE, BETWEEN US.</span>
      </div>
    </section>
    <main id="main-content" tabindex="-1" class="login-panel">
      <div class="login-form">
        <div class="auth-accessibility"><AccessibilitySettings /></div>
        <p class="auth-form-kicker">BETWEEN US / 朋友的生活存档</p>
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
