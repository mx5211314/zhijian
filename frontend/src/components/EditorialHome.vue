<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ArrowDown, ArrowUpRight, MoveUpRight, PenLine } from '@lucide/vue'
import { useRouter } from 'vue-router'
import type { Post } from '../types'
import { useSpaceStore } from '../stores/space'
import { circleCoverUrl } from '../lib/circle-appearance'
import ResponsiveImage from './ResponsiveImage.vue'

const props = defineProps<{ posts: Post[]; loading?: boolean }>()
const space = useSpaceStore()
const router = useRouter()
const now = ref(new Date())
const date = computed(() =>
  new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .format(now.value)
    .replaceAll('/', '.'),
)
const weekday = computed(() =>
  new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    weekday: 'long',
  }).format(now.value),
)
const circles = computed(() =>
  (space.circles ?? []).filter((circle) => circle.status !== 'ARCHIVED'),
)
const photoPost = computed(() => props.posts.find((post) => post.images.length > 0))
const cover = computed(
  () =>
    photoPost.value?.images[0]?.url ??
    (circles.value[0] ? circleCoverUrl(circles.value[0]) : '/images/coast.jpg'),
)
const caption = computed(
  () =>
    photoPost.value?.title.trim() ||
    (photoPost.value ? '朋友镜头里的日常' : circles.value[0]?.name || '把生活，慢慢装订成册。'),
)
const photoAlt = computed(
  () =>
    photoPost.value?.images[0]?.caption?.trim() ||
    (photoPost.value
      ? caption.value
      : circles.value[0]
        ? circles.value[0].name + '的圈子封面'
        : '生活选页：海岸与远山'),
)
function openCover() {
  if (photoPost.value) space.postId = photoPost.value.id
  else if (circles.value[0]) void router.push('/circles/' + circles.value[0].id)
}
function updateDate() {
  if (!document.hidden) now.value = new Date()
}
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  timer = setInterval(updateDate, 60_000)
  document.addEventListener('visibilitychange', updateDate)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  document.removeEventListener('visibilitychange', updateDate)
})
</script>

<template>
  <section class="journal-home" aria-labelledby="journal-title">
    <div class="journal-masthead">
      <span
        ><i aria-hidden="true"></i>我们的日常
        <span class="journal-english" lang="en">DAILY JOURNAL</span></span
      >
      <span class="journal-date"
        >{{ date }}<span>{{ weekday }}</span></span
      >
    </div>
    <header class="journal-heading">
      <div>
        <h1 id="journal-title">平常日子，<span>值得一页。</span></h1>
        <p>和熟悉的人，收藏正在发生的生活。</p>
      </div>
      <span class="journal-seal" aria-hidden="true">小事<br />长存</span>
    </header>
    <div class="journal-feature-grid">
      <figure class="journal-feature" :aria-busy="loading">
        <component
          :is="photoPost || circles.length ? 'button' : 'div'"
          class="journal-photo"
          :type="photoPost || circles.length ? 'button' : undefined"
          :aria-label="
            photoPost
              ? '翻开照片记录：' + caption
              : circles.length
                ? '走进圈子：' + caption
                : undefined
          "
          @click="openCover"
        >
          <ResponsiveImage
            :src="cover"
            :alt="photoAlt"
            sizes="(max-width: 640px) 92vw, 650px"
            priority
            fallback="cover"
            :retry-on-parent="Boolean(photoPost || circles.length)"
          />
          <span class="journal-photo-label">{{
            photoPost ? '朋友的镜头' : circles.length ? '圈子的扉页' : '生活选页'
          }}</span>
          <span v-if="photoPost || circles.length" class="journal-photo-arrow" aria-hidden="true"
            ><MoveUpRight :size="24"
          /></span>
        </component>
        <figcaption class="journal-caption">
          <span class="journal-caption-number" aria-hidden="true">01 /</span>
          <div>
            <h2>{{ caption }}</h2>
            <p>
              {{
                photoPost
                  ? (photoPost.circleName || '仅自己可见') + ' · ' + photoPost.author.displayName
                  : circles.length
                    ? '故事，从我们几个开始。'
                    : '那些微小的、具体的、属于我们的。'
              }}
            </p>
          </div>
        </figcaption>
      </figure>
      <aside class="journal-writing quick-composer" aria-label="今日便笺">
        <div class="journal-note-heading">
          <span>留一张便笺</span><PenLine :size="18" aria-hidden="true" />
        </div>
        <p class="journal-note-title">今天有什么<br />想记住的？</p>
        <p class="journal-note-copy">一顿饭、一阵风，<br />或是突然想起的某个人。</p>
        <button type="button" class="journal-write-button" @click="space.openComposer()">
          记一件小事<ArrowUpRight :size="20" aria-hidden="true" />
        </button>
        <span class="journal-note-foot">写给以后翻到这一页的我们。</span>
      </aside>
    </div>
    <nav class="journal-circle-directory" aria-label="圈子目录">
      <span class="journal-directory-label"
        >圈子目录<ArrowDown :size="13" aria-hidden="true"
      /></span>
      <RouterLink
        v-for="(circle, index) in circles.slice(0, 3)"
        :key="circle.id"
        :to="'/circles/' + circle.id"
        ><span class="journal-directory-number">{{ String(index + 1).padStart(2, '0') }}</span
        ><span>{{ circle.name }}</span
        ><ArrowUpRight :size="14" aria-hidden="true"
      /></RouterLink>
      <RouterLink to="/circles" class="journal-directory-all"
        >{{ circles.length ? '全部圈子' : '从一个圈子开始'
        }}<ArrowUpRight :size="14" aria-hidden="true"
      /></RouterLink>
    </nav>
  </section>
</template>
