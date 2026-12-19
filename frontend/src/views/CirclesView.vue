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
import { circleRecency } from '../lib/circle-recency'
import PageHeader from '../components/PageHeader.vue'
const space = useSpaceStore()
const showArchived = ref(false)
const circles = ref<Circle[]>([]),
  cursor = ref<string>(),
  loading = ref(false),
  error = ref('')
const retryMore = ref(false)
const snoozing = ref<number>()
let disposed = false
async function snooze(circle: Circle) {
  if (snoozing.value !== undefined) return
  snoozing.value = circle.id
  try {
    const updated = await circleOrganization.snooze(circle.id)
    if (disposed) return
    circles.value = circles.value.map((c) => (c.id === updated.id ? updated : c))
    space.message('好的，30 天后再提醒你')
  } catch (cause) {
    if (!disposed) space.message(errorMessage(cause), true)
  } finally {
    if (!disposed) snoozing.value = undefined
  }
}
let active: AbortController | undefined
async function load(more = false) {
  if (more && (loading.value || !cursor.value)) return
  active?.abort()
  const controller = new AbortController()
  active = controller
  retryMore.value = more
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
    if (accessLost(cause)) {
      circles.value = []
      cursor.value = undefined
    }
  } finally {
    if (!controller.signal.aborted) loading.value = false
  }
}
function refresh() {
  active?.abort()
  cursor.value = undefined
  void load()
}
function loadArchived(more = false) {
  void space.loadArchived(more).catch(() => {})
}
watch(showArchived, (opened) => {
  if (opened && !space.archivedCircles.length) loadArchived()
})
watch(() => space.refreshKey, refresh, { immediate: true })
onBeforeUnmount(() => {
  disposed = true
  active?.abort()
})
</script>
<template>
  <PullToRefresh
    class="circles-page gallery-circles-directory"
    :refresh="() => load()"
    :disabled="loading"
  >
    <PageHeader title="我的圈子" description="和熟悉的朋友分享日常、照片和计划。">
      <template #actions>
        <span class="page-header-privacy"><LockKeyhole :size="13" />只属于你和受邀的朋友</span>
        <button
          class="button button-primary circle-create-button"
          @click="space.createCircleOpen = true"
        >
          <Plus :size="14" />新建圈子
        </button>
      </template>
    </PageHeader>
    <div class="circle-page-shortcuts">
      <RouterLink to="/circle-todos" class="button"
        ><CheckCheck :size="16" />圈子待办<ArrowUpRight :size="14" />
      </RouterLink>
      <RouterLink to="/join-requests" class="button"
        ><UserRoundPlus :size="16" />我的入圈申请<ArrowUpRight :size="14"
      /></RouterLink>
      <CircleOrganizationPanel />
    </div>
    <div class="circle-list-heading">
      <h2>我加入的圈子</h2>
      <span v-if="circles.length">{{ circles.length }}{{ cursor ? '+' : '' }} 个 · 置顶优先</span>
    </div>
    <p v-if="loading && !circles.length" class="loading" role="status">正在查看圈子…</p>
    <p v-else-if="!loading && !error && !circles.length" class="circle-list-empty">
      还没有圈子。点上方“新建圈子”，给你们留个地方。
    </p>
    <div v-if="circles.length" class="circle-grid">
      <article
        v-for="(circle, index) in circles"
        :key="circle.id"
        class="min-w-0 gallery-circle-directory-item"
        :data-circle-card="circle.id"
      >
        <span class="gallery-circle-number" aria-hidden="true">{{
          String(index + 1).padStart(2, '0')
        }}</span>
        <RouterLink
          :to="'/circles/' + circle.id"
          class="paper-panel circle-card circle-personality"
          :style="circleThemeStyle(circle.theme)"
          ><ResponsiveImage
            fallback="cover"
            retry-on-parent
            :src="circleCoverUrl(circle)"
            :priority="index === 0"
            sizes="(max-width: 760px) 88px, (max-width: 1180px) 108px, 128px"
            :style="{ objectPosition: '50% ' + (circle.coverPosition ?? 50) + '%' }"
            :alt="circle.name + '的封面'"
            class="circle-card-cover"
          />
          <div class="circle-card-content">
            <span class="circle-privacy-badge"
              ><LockKeyhole :size="12" aria-hidden="true" />私密圈子</span
            >
            <div class="flex justify-between items-center gap-2">
              <h2>
                {{ circle.name }}<span v-if="circle.pinned" class="memory-tag ml-2">置顶</span>
              </h2>
              <ArrowUpRight :size="15" class="text-[var(--theme-ink)] shrink-0" />
            </div>
            <time
              v-if="circleRecency(circle).datetime"
              class="circle-card-recency"
              :datetime="circleRecency(circle).datetime"
              >{{ circleRecency(circle).label }}</time
            >
            <span v-else class="circle-card-recency">{{ circleRecency(circle).label }}</span>
            <p class="circle-card-description">
              {{ circle.description || '不用很热闹，是我们就好。' }}
            </p>
            <div class="circle-card-footer">
              <div class="avatar-stack">
                <Avatar
                  v-for="user in circle.members.slice(0, 3)"
                  :key="user.id"
                  :user="user"
                  :size="34"
                />
              </div>
              <span
                class="circle-card-count"
                :aria-label="circle.memberCount + ' 位成员 · ' + circle.postCount + ' 件小事'"
                >{{ circle.memberCount }} 人 · {{ circle.postCount }} 件小事</span
              >
            </div>
          </div></RouterLink
        >
        <aside
          v-if="circle.inactivityHint"
          class="paper-panel p-4 mt-2 text-[12px] leading-6"
          aria-label="圈子温和提示"
        >
          <p>这里安静了一阵子。想起什么时再来记一笔就好，故事会一直保留。</p>
          <button
            type="button"
            class="text-link mt-2"
            :disabled="snoozing !== undefined"
            @click="snooze(circle)"
          >
            30 天后再提醒
          </button>
        </aside>
      </article>
    </div>
    <p v-if="error" role="alert" class="error-text">
      {{ error
      }}<button type="button" class="text-link" :disabled="loading" @click="load(retryMore)">
        重试加载圈子
      </button>
    </p>
    <ListContinuation
      :enabled="!!cursor && !error"
      :loading="loading"
      label="加载更多圈子"
      @more="load(true)"
    />
    <section class="mt-8">
      <button class="text-link" :aria-expanded="showArchived" @click="showArchived = !showArchived">
        {{ showArchived ? '收起' : '查看' }}已归档的圈子 · {{ space.archivedCircles.length
        }}{{ space.archivedCursor ? '+' : '' }}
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
            fallback="cover"
            retry-on-parent
            :src="circleCoverUrl(circle)"
            sizes="(max-width: 760px) 88px, (max-width: 1180px) 108px, 128px"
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
            <span class="text-[12px] text-[var(--theme-muted)]"
              >{{ circle.memberCount }} 位成员 · {{ circle.postCount }} 件往日记录</span
            >
          </div>
        </RouterLink>
      </div>
      <template v-if="showArchived">
        <p
          v-if="!space.archivedCircles.length && !space.archivedLoading && !space.archivedError"
          class="text-[13px] text-[var(--theme-muted)] mt-4"
        >
          还没有已归档的圈子。归档后，当前圈友仍可在这里只读查看。
        </p>
        <p v-if="space.archivedError" role="alert" class="error-text">
          {{ space.archivedError
          }}<button
            type="button"
            class="text-link min-h-11 min-w-11 justify-center ml-2"
            :disabled="space.archivedLoading"
            @click="loadArchived(space.archivedRetryMore)"
          >
            重试
          </button>
        </p>
        <ListContinuation
          :enabled="!!space.archivedCursor && !space.archivedError"
          :loading="space.archivedLoading"
          label="加载更多归档圈子"
          @more="loadArchived(true)"
        />
      </template>
    </section>
    <div class="mt-6 py-4 flex gap-3 text-[var(--theme-muted)]">
      <Users :size="17" class="shrink-0 mt-0.5" />
      <p class="text-[13px] leading-6">
        同一个朋友，可以出现在不同的圈子里。<br />但每个圈子的故事，只有这个圈子的人能看见。
      </p>
    </div>
  </PullToRefresh>
</template>

<style scoped>
#app .circle-card .circle-card-recency {
  display: block;
  margin-top: 3px;
  color: var(--circle-color, var(--theme-ink));
  font-size: 12px;
  font-weight: 500;
  line-height: 1.6;
}
#app .circle-card .circle-card-description {
  min-height: 0;
  margin-top: 5px;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-size: 13px;
  line-height: 1.7;
}
:root[data-accessibility-large-text] #app .circle-card .circle-card-recency,
:root[data-accessibility-large-text] #app .circle-card .circle-card-description {
  font-size: var(--ui-hint-size);
}
:root[data-accessibility-high-contrast] #app .circle-card .circle-card-recency {
  color: var(--theme-ink);
}
</style>
