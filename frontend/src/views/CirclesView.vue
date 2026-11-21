<script setup lang="ts">
import { ref } from 'vue'
import { ArrowUpRight, LockKeyhole, Plus, Users } from '@lucide/vue'
import { useSpaceStore } from '../stores/space'
import { circleCoverUrl, circleThemeStyle } from '../lib/circle-appearance'
import Avatar from '../components/Avatar.vue'
const space = useSpaceStore()
const showArchived = ref(false)
</script>
<template>
  <header class="pt-2">
    <div class="section-kicker">A PLACE FOR OUR PEOPLE</div>
    <div class="flex items-start justify-between gap-4 mt-3 flex-wrap">
      <div>
        <h1 class="page-title">不同的我们，都有一席之地。</h1>
        <p class="page-description">圈子不必按人生阶段分。可以是共同爱好，也可以只是“我们几个”。</p>
      </div>
    </div>
    <div class="flex items-center justify-between mt-6 gap-3">
      <span class="text-[11px] text-[#666f5a] flex gap-1.5 items-center"
        ><LockKeyhole :size="12" />只属于你和受邀的朋友</span
      ><button class="button button-primary" @click="space.createCircleOpen = true">
        <Plus :size="14" />新建圈子
      </button>
    </div>
  </header>
  <div class="circle-grid">
    <RouterLink
      v-for="circle in space.circles"
      :key="circle.id"
      :to="'/circles/' + circle.id"
      class="paper-panel circle-card circle-personality"
      :style="circleThemeStyle(circle.theme)"
      ><img
        :src="circleCoverUrl(circle)"
        :style="{ objectPosition: '50% ' + (circle.coverPosition ?? 50) + '%' }"
        :alt="circle.name + '的封面'"
        class="circle-card-cover"
      />
      <div class="circle-card-content">
        <div class="flex justify-between items-center gap-2">
          <h2>{{ circle.name }}</h2>
          <ArrowUpRight :size="15" class="text-[#686f5c] shrink-0" />
        </div>
        <p>{{ circle.description || '不用很热闹，是我们就好。' }}</p>
        <div class="flex items-center justify-between gap-2 mt-4">
          <div class="avatar-stack">
            <Avatar
              v-for="user in circle.members.slice(0, 3)"
              :key="user.id"
              :user="user"
              :size="26"
            />
          </div>
          <span class="text-[11px] text-[#686f5d]"
            >{{ circle.memberCount }} 位朋友 · {{ circle.postCount }} 件小事</span
          >
        </div>
      </div></RouterLink
    ><button class="empty-state !min-h-66 !p-6" @click="space.createCircleOpen = true">
      <div class="empty-illustration !size-12"><Plus :size="22" /></div>
      <h3 class="!text-[14px]">还有一群特别的人？</h3>
      <p>给你们留一个独立的小空间。</p>
    </button>
  </div>
  <section v-if="space.archivedCircles.length" class="mt-8">
    <button class="text-link" :aria-expanded="showArchived" @click="showArchived = !showArchived">
      {{ showArchived ? '收起' : '查看' }}已归档的圈子 · {{ space.archivedCircles.length }}
    </button>
    <div v-if="showArchived" class="circle-grid">
      <RouterLink
        v-for="circle in space.archivedCircles"
        :key="circle.id"
        :to="'/circles/' + circle.id"
        class="paper-panel circle-card circle-personality opacity-75"
        :style="circleThemeStyle(circle.theme)"
      >
        <img
          :src="circleCoverUrl(circle)"
          :style="{ objectPosition: '50% ' + (circle.coverPosition ?? 50) + '%' }"
          :alt="circle.name + '封面'"
          class="circle-card-cover"
        />
        <div class="circle-card-content">
          <div class="flex justify-between">
            <h2>{{ circle.name }}</h2>
            <span class="memory-tag">已归档</span>
          </div>
          <p>{{ circle.description }}</p>
          <span class="text-[11px] text-[#686f5d]"
            >{{ circle.memberCount }} 位朋友 · {{ circle.postCount }} 件往日记录</span
          >
        </div>
      </RouterLink>
    </div>
  </section>
  <div class="mt-7 py-5 flex gap-3 text-[#666d5a]">
    <Users :size="17" class="shrink-0 mt-0.5" />
    <p class="text-[11px] leading-7">
      同一个朋友，可以出现在不同的圈子里。<br />但每个圈子的故事，只有这个圈子的人能看见。
    </p>
  </div>
</template>
