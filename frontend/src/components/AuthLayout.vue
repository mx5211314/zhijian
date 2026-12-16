<script setup lang="ts">
import BrandMark from './BrandMark.vue'
import AccessibilitySettings from './AccessibilitySettings.vue'
</script>

<template>
  <div class="login-layout">
    <section class="login-cover" aria-label="关于之间">
      <RouterLink to="/" class="login-brand" aria-label="之间首页">
        <BrandMark :size="42" />
        <span>之间<small lang="en">BETWEEN US</small></span>
      </RouterLink>
      <div class="auth-cover-story">
        <h2>和朋友一起，<br />记住平常的日子。</h2>
        <p>分享照片、记录近况，也能一起写下各自记得的故事。</p>
      </div>
      <img class="auth-scenery" aria-hidden="true" src="/images/table.jpg" alt="" />
      <p class="gallery-auth-caption">热汤还在，话也没说完。</p>
    </section>
    <main id="main-content" tabindex="-1" class="login-panel">
      <div class="login-form">
        <RouterLink to="/" class="gallery-auth-mobile-brand" aria-label="之间首页"><BrandMark :size="30" /><span>之间<i>.</i></span></RouterLink>
        <div class="auth-accessibility"><AccessibilitySettings /></div>
        <slot />
        <nav aria-label="使用与隐私" class="auth-links">
          <RouterLink to="/privacy">隐私说明</RouterLink>
          <RouterLink to="/terms">使用约定</RouterLink>
          <RouterLink to="/help">帮助中心</RouterLink>
        </nav>
      </div>
    </main>
  </div>
</template>
