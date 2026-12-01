<template>
  <div class="list-placeholder" role="status" aria-busy="true" aria-label="正在读取记录">
    <span class="sr-only">正在读取记录…</span>
    <div v-for="item in 2" :key="item" class="list-placeholder-card" aria-hidden="true">
      <div class="list-placeholder-author"><i /><span /></div>
      <div class="list-placeholder-line" />
      <div class="list-placeholder-line short" />
    </div>
  </div>
</template>
