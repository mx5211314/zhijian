<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { CalendarDays, PenLine } from '@lucide/vue'
import { useAuthStore } from '../stores/auth'
import { useSpaceStore } from '../stores/space'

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
  <header class="gallery-home-heading" aria-label="我们的日常">
    <div><p class="gallery-kicker"><span></span>我们的日常<CalendarDays :size="14" aria-hidden="true" /><time>{{ date.format(now) }}</time></p><h1>生活的小事，<span>朋友常在。</span></h1></div>
    <div class="gallery-home-greeting"><p>{{ greeting }}<span v-if="auth.user">，{{ auth.user.displayName }}</span>。<br>不必去远方，一起的日子就值得记住。</p><button type="button" class="text-link" @click="space.openComposer()"><PenLine :size="17" />今天想记点什么？</button></div>
  </header>
</template>
