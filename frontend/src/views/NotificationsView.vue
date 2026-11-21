<script setup lang="ts">
import { CheckCheck, MessageCircle, Users } from '@lucide/vue'
import { useSpaceStore } from '../stores/space'
import { api, errorMessage } from '../lib/api'
import { relativeDate } from '../lib/format'
import Avatar from '../components/Avatar.vue'
import EmptyState from '../components/EmptyState.vue'
const space = useSpaceStore()
async function readAll() {
  try {
    await api.readNotifications()
    await space.load()
    space.message('消息都看过啦')
  } catch (e) {
    space.message(errorMessage(e), true)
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
    ><button class="text-link" v-if="space.unread" @click="readAll">
      <CheckCheck :size="14" />全部标为已读
    </button>
  </div>
  <section v-if="space.notifications.length" class="paper-panel overflow-hidden">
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
  <EmptyState v-else title="暂时没有新回应" text="发一条小事、邀请一位朋友，故事会慢慢热闹起来。" />
</template>
