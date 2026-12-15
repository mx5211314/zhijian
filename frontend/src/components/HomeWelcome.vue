<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { BookHeart, CalendarDays, PenLine } from '@lucide/vue'
import { useAuthStore } from '../stores/auth'
import { useSpaceStore } from '../stores/space'
import Avatar from './Avatar.vue'

const auth = useAuthStore()
const space = useSpaceStore()
const now = ref(new Date())
const date = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', month: 'long', day: 'numeric', weekday: 'long',
})
const clock = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', hourCycle: 'h23', hour: '2-digit',
})
const greeting = computed(() => {
  const hour = Number(clock.formatToParts(now.value).find(part => part.type === 'hour')?.value)
  if (hour < 5) return '夜深了'
  if (hour < 11) return '早上好'
  if (hour < 14) return '中午好'
  if (hour < 18) return '下午好'
  return '晚上好'
})
function refreshDate() {
  if (!document.hidden) now.value = new Date()
}
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  timer = setInterval(refreshDate, 60_000)
  document.addEventListener('visibilitychange', refreshDate)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  document.removeEventListener('visibilitychange', refreshDate)
})
</script>

<template>
  <section class="day-intro" aria-label="我们的日常">
    <div class="day-scenery">
      <div class="day-copy">
        <p><CalendarDays :size="15" aria-hidden="true" />{{ date.format(now) }}</p>
        <h1>{{ greeting }}<span v-if="auth.user">，{{ auth.user.displayName }}</span></h1>
      </div>
    </div>
    <div class="quick-composer day-compose" role="group" aria-label="快捷发布">
      <Avatar v-if="auth.user" :user="auth.user" :size="38" />
      <button type="button" class="write-prompt" @click="space.openComposer()">
        今天想记点什么？
      </button>
      <button type="button" class="day-write" aria-label="记一件小事" @click="space.openComposer()">
        <PenLine :size="18" aria-hidden="true" /><span>记一件小事</span>
      </button>
      <button type="button" class="day-memory" aria-label="写一段共同回忆" @click="space.openComposer('MEMORY')">
        <BookHeart :size="19" aria-hidden="true" /><span><span class="sr-only">写一段</span>共同回忆</span>
      </button>
    </div>
  </section>
</template>
