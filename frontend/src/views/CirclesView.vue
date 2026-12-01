<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { ArrowUpRight, CheckCheck, LockKeyhole, Plus, Users, UserRoundPlus } from '@lucide/vue'
import { useSpaceStore } from '../stores/space'
import { circleCoverUrl, circleThemeStyle } from '../lib/circle-appearance'
import Avatar from '../components/Avatar.vue'
import ListContinuation from '../components/ListContinuation.vue'
import { api, errorMessage } from '../lib/api'
import { accessLost, mergePage } from '../lib/list-loading'
import type { Circle } from '../types'
import PullToRefresh from '../components/PullToRefresh.vue'
import ResponsiveImage from '../components/ResponsiveImage.vue'
import CircleOrganizationPanel from '../components/CircleOrganizationPanel.vue'
import { circleOrganization } from '../lib/circle-organization'
const space = useSpaceStore()
const showArchived = ref(false)
const circles = ref<Circle[]>([]), cursor = ref<string>(), loading = ref(false), error = ref('')
const snoozing = ref<number>()
let disposed = false
async function snooze(circle: Circle) {
  if (snoozing.value !== undefined) return
  snoozing.value = circle.id
  try {
    const updated = await circleOrganization.snooze(circle.id)
    if (disposed) return
    circles.value = circles.value.map(c => c.id === updated.id ? updated : c)
    space.message('好的，30 天后再提醒你')
  } catch (cause) { if (!disposed) space.message(errorMessage(cause), true) }
  finally { if (!disposed) snoozing.value = undefined }
}
let active: AbortController | undefined
async function load(more = false) {
  if (more && (loading.value || !cursor.value)) return
  active?.abort()
  const controller = new AbortController()
  active = controller
  loading.value = true
  error.value = ''
  try {
    const page = await api.circlesPage(more ? cursor.value : undefined, controller.signal)
    if (controller.signal.aborted) return
    circles.value = more ? mergePage(circles.value, page.items) : page.items
    cursor.value = page.nextCursor ?? undefined
  } catch (cause) {
    if (controller.signal.aborted) return
    error.value = errorMessage(cause)
    if (accessLost(cause)) { circles.value = []; cursor.value = undefined }
  } finally { if (!controller.signal.aborted) loading.value = false }
}
function refresh() {
  active?.abort()
  cursor.value = undefined
  void load()
}
function loadArchived(more = false) { void space.loadArchived(more).catch(() => {}) }
watch(showArchived, (opened) => { if (opened && !space.archivedCircles.length) loadArchived() })
watch(() => space.refreshKey, refresh, { immediate: true })
onBeforeUnmount(() => { disposed = true; active?.abort() })
</script>
<template>
  <PullToRefresh :refresh="() => load()" :disabled="loading">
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
  <div class="circle-page-shortcuts">
  <RouterLink to="/circle-todos" class="button"
    ><CheckCheck :size="16" />圈子待办<ArrowUpRight :size="14" />
  </RouterLink>
  <RouterLink to="/join-requests" class="button"
    ><UserRoundPlus :size="16" />我的入圈申请<ArrowUpRight :size="14"
  /></RouterLink>
  </div>
  <div class="mt-4 flex flex-wrap items-center gap-3"><CircleOrganizationPanel /><span class="text-[11px] text-[#666f5a]">置顶在前，按你的习惯排列。</span></div>
  <div class="circle-grid">
    <article v-for="(circle, index) in circles" :key="circle.id" class="min-w-0" :data-circle-card="circle.id">
    <RouterLink
      :to="'/circles/' + circle.id"
      class="paper-panel circle-card circle-personality"
      :style="circleThemeStyle(circle.theme)"
      ><ResponsiveImage
        :src="circleCoverUrl(circle)"
        :priority="index === 0"
        sizes="(max-width: 639px) 90vw, (max-width: 1023px) 45vw, 360px"
        :style="{ objectPosition: '50% ' + (circle.coverPosition ?? 50) + '%' }"
        :alt="circle.name + '的封面'"
        class="circle-card-cover"
      />
      <div class="circle-card-content">
        <div class="flex justify-between items-center gap-2">
          <h2>{{ circle.name }}<span v-if="circle.pinned" class="memory-tag ml-2">置顶</span></h2>
          <ArrowUpRight :size="15" class="text-[#686f5c] shrink-0" />
        </div>
        <p>{{ circle.description || '不用很热闹，是我们就好。' }}</p>
        <div class="circle-card-footer">
          <div class="avatar-stack">
            <Avatar
              v-for="user in circle.members.slice(0, 3)"
              :key="user.id"
              :user="user"
              :size="34"
            />
          </div>
          <span class="circle-card-count"
            >{{ circle.memberCount }} 位朋友 · {{ circle.postCount }} 件小事</span
          >
        </div>
      </div></RouterLink>
      <aside v-if="circle.inactivityHint" class="paper-panel p-4 mt-2 text-[12px] leading-6" aria-label="圈子温和提示">
        <p>这里安静了一阵子。想起什么时再来记一笔就好，故事会一直保留。</p>
        <button type="button" class="text-link mt-2" :disabled="snoozing !== undefined" @click="snooze(circle)">30 天后再提醒</button>
      </aside>
    </article>
    <button class="empty-state !min-h-66 !p-6" @click="space.createCircleOpen = true">
      <div class="empty-illustration !size-12"><Plus :size="22" /></div>
      <h3 class="!text-[14px]">还有一群特别的人？</h3>
      <p>给你们留一个独立的小空间。</p>
    </button>
  </div>
  <p v-if="error" role="alert" class="error-text">{{ error }}<button type="button" class="text-link" @click="load(!!cursor)">重试加载圈子</button></p>
  <ListContinuation :enabled="!!cursor && !error" :loading="loading" label="加载更多圈子" @more="load(true)" />
  <section class="mt-8">
    <button class="text-link" :aria-expanded="showArchived" @click="showArchived = !showArchived">
      {{ showArchived ? '收起' : '查看' }}已归档的圈子 · {{ space.archivedCircles.length }}{{ space.archivedCursor ? '+' : '' }}
    </button>
    <div v-if="showArchived" class="circle-grid">
      <RouterLink
        v-for="circle in space.archivedCircles"
        :key="circle.id"
        :to="'/circles/' + circle.id"
        class="paper-panel circle-card circle-personality opacity-75"
        :style="circleThemeStyle(circle.theme)"
      >
        <ResponsiveImage
          :src="circleCoverUrl(circle)"
          sizes="(max-width: 639px) 90vw, (max-width: 1023px) 45vw, 360px"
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
    <template v-if="showArchived">
      <p v-if="!space.archivedCircles.length && !space.archivedLoading && !space.archivedError" class="text-[12px] text-[#666f5a] mt-4">还没有已归档的圈子。归档后，当前圈友仍可在这里只读查看。</p>
      <p v-if="space.archivedError" role="alert" class="error-text">{{ space.archivedError }}<button type="button" class="text-link" @click="loadArchived(!!space.archivedCursor)">重试</button></p>
      <ListContinuation :enabled="!!space.archivedCursor && !space.archivedError" :loading="space.archivedLoading" label="加载更多归档圈子" @more="loadArchived(true)" />
    </template>
  </section>
  <div class="mt-7 py-5 flex gap-3 text-[#666d5a]">
    <Users :size="17" class="shrink-0 mt-0.5" />
    <p class="text-[11px] leading-7">
      同一个朋友，可以出现在不同的圈子里。<br />但每个圈子的故事，只有这个圈子的人能看见。
    </p>
  </div>
  </PullToRefresh>
</template>
