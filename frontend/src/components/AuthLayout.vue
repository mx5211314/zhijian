<script setup lang="ts">
import { Leaf } from '@lucide/vue'
</script>
<template>
  <div class="login-layout">
    <section class="login-cover">
      <img src="/images/mountain.jpg" alt="宁静的山间湖泊" /><RouterLink
        to="/"
        class="flex gap-3 items-center w-fit"
        ><span class="brand-symbol !bg-white/15 !text-white">间</span
        ><span
          ><span class="block text-[25px] tracking-[5px]">之间</span
          ><span class="block text-[11px] tracking-[2px] text-white/80">BETWEEN US</span></span
        ></RouterLink
      >
      <div class="my-10">
        <div class="text-[11px] tracking-[3px] text-white/85 mb-5">A PLACE FOR OUR STORIES</div>
        <h2 class="font-serif text-[38px] leading-[1.8] max-sm:text-[25px]">
          世界很大，<br />我们的小事也很重要。
        </h2>
        <p class="text-[12px] text-white/85 mt-6 leading-8">
          一些朋友，几个小圈子。<br />把值得记住的日子，慢慢留在这里。
        </p>
      </div>
      <p class="text-[11px] text-white/85 flex gap-2 items-center">
        <Leaf :size="12" />从熟悉的人开始，让故事慢慢发生。
      </p>
    </section>
    <main class="login-panel">
      <div class="login-form">
        <slot />
        <nav aria-label="使用与隐私" class="flex justify-center flex-wrap gap-5 mt-6 text-xs">
          <RouterLink to="/privacy" class="text-link min-h-11">隐私说明</RouterLink
          ><RouterLink to="/terms" class="text-link min-h-11">使用约定</RouterLink>
        </nav>
      </div>
    </main>
  </div>
</template>
