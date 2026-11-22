<script setup lang="ts">
import { ref } from 'vue'
import { CheckCheck, LoaderCircle, MessageCircle, Users } from '@lucide/vue'
import { useSpaceStore } from '../stores/space'
import { api, errorMessage } from '../lib/api'
import { relativeDate } from '../lib/format'
import Avatar from '../components/Avatar.vue'
import EmptyState from '../components/EmptyState.vue'
const space = useSpaceStore()
const reading = ref(false)
async function retry() {
  if (space.loading) return
  try {
    await space.load()
  } catch {
    /* 具体原因由列表错误区域展示。 */
  }
}
async function readAll() {
  if (reading.value || !space.unread || space.loading) return
  reading.value = true
  // 仅标记本次已加载的通知；提交期间新收到的消息不在本地误标已读。
  const ids = new Set(space.notifications.map((item) => item.id))
  try {
    await api.readNotifications()
    space.notifications = space.notifications.map((item) =>
      ids.has(item.id) ? { ...item, read: true } : item,
    )
    space.message('消息都看过啦')
    try {
      await space.load()
    } catch {
      /* 已读已成功，刷新失败不能假报标记失败。 */
    }
  } catch (e) {
    space.message(errorMessage(e), true)
  } finally {
    reading.value = false
  }
}
</script>
<template>
  <header class="pt-2 mb-6">
    <div class="section-kicker">SOMEONE REMEMBERS TOO</div>
    <h1 class="page-title mt-3">你的故事，有人回应。</h1>
    <p class="page-description">朋友补上的记忆、接上的话，都在这里。</p>
  </header>
  <div class="section-heading">
    <span class="text-[12px] text-[#667057]">{{
      space.unread ? space.unread + ' 条还没读的回应' : '所有回应'
    }}</span
    ><button
      class="text-link"
      v-if="space.unread"
      :disabled="reading || space.loading"
      @click="readAll"
    >
      <LoaderCircle v-if="reading" :size="14" class="spinner" /><CheckCheck v-else :size="14" />{{
        reading ? '正在标记…' : '全部标为已读'
      }}
    </button>
  </div>
  <div v-if="space.loadError" class="mb-4">
    <p class="error-text" role="alert">{{ space.loadError }}</p>
    <button class="button mt-3" :disabled="space.loading" @click="retry">重新加载消息</button>
  </div>
  <p v-if="space.loading" class="loading" role="status">
    <LoaderCircle :size="18" class="spinner" />正在取回回应…
  </p>
  <section
    v-if="space.notifications.length"
    class="paper-panel overflow-hidden"
    :aria-busy="space.loading"
  >
    <button
      v-for="item in space.notifications"
      :key="item.id"
      class="notification-item"
      :class="{ unread: !item.read }"
      @click="space.postId = item.postId"
    >
      <Avatar :user="item.actor" :size="38" />
      <div class="flex-1 min-w-0">
        <div class="text-[12px] text-[#5d714e]">
          <span class="font-medium">{{ item.actor.displayName }}</span
          >{{ item.kind === 'CONTRIBUTION' ? ' 给回忆补上了一个视角' : ' 和你聊了聊这件小事' }}
        </div>
        <p class="text-[11px] text-[#656f59] mt-2 line-clamp-2">{{ item.body }}</p>
        <div class="text-[11px] text-[#666e5c] mt-3 flex items-center gap-2">
          <Users v-if="item.kind === 'CONTRIBUTION'" :size="11" /><MessageCircle
            v-else
            :size="11"
          /><span class="truncate">{{ item.postTitle }}</span
          ><span class="ml-auto shrink-0">{{ relativeDate(item.createdAt) }}</span>
        </div>
      </div>
      <span v-if="!item.read" class="size-1.5 rounded-full bg-[#b79b69] mt-2 shrink-0" />
    </button>
  </section>
  <EmptyState
    v-if="space.loaded && !space.loading && !space.loadError && !space.notifications.length"
    title="暂时没有新回应"
    text="发一条小事、邀请一位朋友，故事会慢慢热闹起来。"
  />
</template>
