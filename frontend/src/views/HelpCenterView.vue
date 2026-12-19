<script setup lang="ts">
import AppSelect from '../components/AppSelect.vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  CircleHelp,
  LoaderCircle,
  MessageSquareText,
  Search,
} from '@lucide/vue'
import { useRoute, useRouter } from 'vue-router'
import axios from 'axios'
import { helpApi, helpCategories, type HelpArticle, type HelpSummary } from '../lib/help'
import { errorMessage } from '../lib/api'
import { fullDate } from '../lib/format'

const route = useRoute(),
  router = useRouter()
const query = ref(typeof route.query.query === 'string' ? route.query.query.slice(0, 100) : '')
const kind = ref('all'),
  category = ref('all')
const items = ref<HelpSummary[]>([]),
  article = ref<HelpArticle>()
const loading = ref(false),
  error = ref('')
const slug = computed(() => (typeof route.params.slug === 'string' ? route.params.slug : ''))
const paragraphs = computed(() => article.value?.body.split(/\n\s*\n/).filter(Boolean) ?? [])
let controller: AbortController | undefined,
  version = 0
async function load() {
  controller?.abort()
  controller = new AbortController()
  const request = ++version
  loading.value = true
  error.value = ''
  article.value = undefined
  try {
    if (slug.value) {
      const next = await helpApi.detail(slug.value, controller.signal)
      if (request === version) article.value = next
    } else {
      const next = await helpApi.list(
        { query: query.value.trim(), kind: kind.value, category: category.value },
        controller.signal,
      )
      if (request === version) items.value = next
    }
  } catch (cause) {
    if (request === version && !axios.isCancel(cause)) error.value = errorMessage(cause)
  } finally {
    if (request === version) loading.value = false
  }
}
watch([slug, () => route.query.query], () => {
  query.value = typeof route.query.query === 'string' ? route.query.query.slice(0, 100) : ''
  void load()
}, { immediate: true })
watch([kind, category], () => {
  if (!slug.value) void load()
})
onBeforeUnmount(() => {
  version++
  controller?.abort()
})
async function search() {
  const next = query.value.trim().slice(0, 100)
  const current = typeof route.query.query === 'string' ? route.query.query : ''
  if (!slug.value && next === current) { void load(); return }
  await router.replace({
    path: '/help',
    query: next ? { query: next } : {},
  })
}
</script>
<template>
  <main id="main-content" class="help-page" tabindex="-1">
    <div class="help-topbar">
      <RouterLink :to="slug ? '/help' : '/'" class="text-link"
        ><ArrowLeft :size="16" />{{ slug ? '返回帮助中心' : '回到之间' }}</RouterLink
      ><RouterLink to="/feedback" class="text-link"
        ><MessageSquareText :size="16" />我的反馈</RouterLink
      >
    </div>
    <header class="help-hero" :class="{ 'feature-page-heading': !slug }">
      <div class="help-hero-icon"><BookOpen :size="26" /></div>
      <h1>{{ article ? article.title : '有问题，来这里找答案' }}</h1>
      <p>{{ article ? article.summary : '从一份操作说明开始，也可以直接把问题告诉我们。' }}</p>
    </header>
    <div v-if="!slug" class="help-content">
      <form class="help-search" role="search" @submit.prevent="search">
        <Search :size="20" aria-hidden="true" /><label for="help-query" class="sr-only"
          >搜索帮助</label
        ><input
          id="help-query"
          v-model="query"
          maxlength="100"
          type="search"
          placeholder="试试“上传失败”“权限”“找回账号”"
        /><button class="button button-primary" type="submit" :disabled="loading">搜索</button>
      </form>
      <div class="help-toolbar">
        <nav aria-label="帮助类型">
          <button
            v-for="entry in [
              ['all', '全部帮助'],
              ['FAQ', '常见问题'],
              ['GUIDE', '操作说明'],
            ] as const"
            :key="entry[0]"
            type="button"
            :aria-pressed="kind === entry[0]"
            @click="kind = entry[0]"
          >
            {{ entry[1] }}
          </button>
        </nav>
        <label class="help-category"
          ><span class="sr-only">帮助分类</span
          ><AppSelect v-model="category" class="input">
            <option value="all">所有分类</option>
            <option v-for="(label, key) in helpCategories" :key="key" :value="key">
              {{ label }}
            </option>
          </AppSelect></label
        >
      </div>
      <p v-if="!loading && !error" class="help-result-count" role="status">
        {{ query.trim() ? '搜索结果' : '为你整理的帮助' }} · {{ items.length }} 篇
      </p>
      <section v-if="!loading && !error && items.length" class="help-grid" aria-label="帮助文档">
        <RouterLink
          v-for="item in items"
          :key="item.id"
          :to="'/help/' + item.slug"
          class="paper-panel help-card"
          ><div class="help-card-meta">
            <span
              ><CircleHelp v-if="item.kind === 'FAQ'" :size="15" /><BookOpen v-else :size="15" />{{
                item.kind === 'FAQ' ? '常见问题' : '操作说明'
              }}</span
            ><span>{{ helpCategories[item.category] }}</span>
          </div>
          <h2>{{ item.title }}</h2>
          <p>{{ item.summary }}</p>
          <span class="help-card-open">阅读说明<ArrowUpRight :size="16" /></span
        ></RouterLink>
      </section>
      <div v-else-if="!loading && !error" class="paper-panel help-empty">
        <CircleHelp :size="30" />
        <h2>还没找到对应的说明</h2>
        <p>换一个关键词试试，或提交问题，让管理员帮你看看。</p>
        <RouterLink to="/feedback" class="button">提交问题</RouterLink>
      </div>
    </div>
    <article v-else-if="article" class="paper-panel help-article">
      <div class="help-article-meta">
        <span
          >{{ article.kind === 'FAQ' ? '常见问题' : '操作说明' }} ·
          {{ helpCategories[article.category] }}</span
        ><time :datetime="article.updatedAt">更新于 {{ fullDate(article.updatedAt) }}</time>
      </div>
      <div class="help-article-body">
        <p v-for="(paragraph, index) in paragraphs" :key="index">{{ paragraph }}</p>
      </div>
      <details v-if="article.slug === 'upload-failed'" class="help-upload-specs">
        <summary>查看照片格式与大小限制</summary>
        <p>发布照片时会自动处理常见图片，无需提前压缩；每条记录最多 6 张。支持 JPG、PNG、WebP、GIF、BMP，动画只保留首帧；HEIC 请先转成 JPG 或 PNG，SVG 不支持。</p>
        <p>原图最多 32 MB、4000 万像素、单边 16384px；自动处理后单边最多 2560px、文件最多 8 MB、2500 万像素。确实超限时，上传处会指出具体照片和原因。</p>
      </details>
      <RouterLink to="/help" class="text-link"><ArrowLeft :size="16" />查看其他帮助</RouterLink>
    </article>
    <p v-if="loading" role="status" class="help-loading">
      <LoaderCircle :size="20" class="help-spinner" />正在读取帮助…
    </p>
    <div v-if="error" class="paper-panel help-empty">
      <p class="error-text" role="alert">{{ error }}</p>
      <button type="button" class="button" @click="load">重新读取</button
      ><RouterLink to="/help" class="text-link">查看全部帮助</RouterLink>
    </div>
    <aside class="help-contact">
      <div>
        <h2>还需要一点帮助？</h2>
        <p>描述遇到的情况，管理员会在站内回复。你可以随时查看处理进度。</p>
      </div>
      <RouterLink to="/feedback" class="button button-primary"
        ><MessageSquareText :size="17" />提交问题</RouterLink
      >
    </aside>
    <footer class="help-footer">
      <span>之间 · 让小事慢慢发生</span><RouterLink to="/privacy">隐私说明</RouterLink>
    </footer>
  </main>
</template>
<style scoped>
.help-upload-specs { margin-block: 20px; font-size: 13px; line-height: 1.9; }
.help-upload-specs summary { min-height: 44px; padding-block: 10px; cursor: pointer; }
.help-upload-specs p { margin-top: 12px; }
.help-page {
  min-height: 100dvh;
  background: var(--theme-surface-soft);
  color: var(--theme-ink);
  padding: 24px max(18px, calc((100vw - 960px) / 2)) 26px;
  overflow-wrap: anywhere;
}
.help-topbar {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  font-size: 13px;
}
.help-topbar a {
  min-height: 44px;
}
.help-hero {
  padding: 38px 0 32px;
  max-width: 800px;
}
.help-hero-icon {
  width: 48px;
  height: 48px;
  border-radius: 10px;
  background: var(--theme-accent-soft);
  display: grid;
  place-items: center;
  margin-bottom: 16px;
  color: var(--theme-accent);
}
.help-hero h1 {
  font-size: clamp(24px, 4vw, 32px);
  line-height: 1.35;
  font-weight: 600;
  margin: 8px 0;
}
.help-hero > p:last-child {
  color: var(--theme-muted);
  line-height: 1.65;
  font-size: 14px;
}
.help-search {
  display: flex;
  align-items: center;
  gap: 12px;
  background: var(--theme-surface);
  padding: 8px 10px 8px 14px;
  border: 1px solid var(--theme-line);
  border-radius: 10px;
  box-shadow: none;
}
.help-search input {
  min-width: 0;
  flex: 1;
  padding: 10px 0;
  background: none;
  outline: none;
  border: 0;
  font-size: 14px;
}
.help-search:focus-within {
  outline: 2px solid var(--theme-focus);
  outline-offset: 2px;
}
.help-search button {
  min-height: 44px;
}
.help-toolbar {
  display: flex;
  gap: 16px;
  align-items: center;
  justify-content: space-between;
  margin: 26px 0 16px;
  flex-wrap: wrap;
}
.help-toolbar nav {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.help-toolbar nav button {
  min-height: 44px;
  padding: 8px 14px;
  border-radius: 24px;
  color: var(--theme-ink);
  border: 1px solid transparent;
}
.help-toolbar nav button[aria-pressed='true'] {
  background: var(--theme-surface-soft);
  border-color: var(--theme-line);
  color: var(--theme-ink);
  font-weight: 600;
}
.help-category {
  min-width: 130px;
}
.help-category select {
  min-height: 44px;
  font-size: 13px;
}
.help-result-count {
  font-size: 12px;
  color: var(--theme-muted);
  margin-bottom: 12px;
}
.help-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}
.help-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 10px;
  padding: 20px;
  background: var(--theme-surface);
  transition:
    transform 0.15s,
    border-color 0.15s;
}
.help-card:hover {
  border-color: var(--theme-line-strong);
  transform: translateY(-2px);
}
.help-card-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 12px;
  color: var(--theme-muted);
}
.help-card-meta > span:first-child {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.help-card h2 {
  font-size: 17px;
  line-height: 1.45;
  margin: 4px 0 0;
}
.help-card p {
  font-size: 13px;
  color: var(--theme-muted);
  line-height: 1.65;
  margin: 0;
}
.help-card-open {
  display: flex;
  gap: 6px;
  align-items: center;
  font-size: 12px;
  color: var(--theme-accent);
  padding-top: 8px;
  margin-top: auto;
}
.help-contact {
  display: flex;
  justify-content: space-between;
  gap: 20px;
  align-items: center;
  margin: 28px 0 18px;
  padding: 20px;
  background: var(--theme-surface-soft);
  border: 1px solid var(--theme-line);
  border-radius: 10px;
}
.help-contact h2 {
  font-size: 18px;
  margin: 0 0 6px;
}
.help-contact p {
  font-size: 13px;
  color: var(--theme-muted);
  line-height: 1.65;
  margin: 0;
}
.help-contact .button {
  flex-shrink: 0;
  min-height: 44px;
}
.help-footer {
  display: flex;
  justify-content: space-between;
  gap: 18px;
  flex-wrap: wrap;
  color: var(--theme-muted);
  font-size: 12px;
  padding: 12px 0;
}
.help-footer a {
  min-height: 44px;
  display: inline-flex;
  align-items: center;
}
.help-article {
  padding: 24px clamp(16px, 4vw, 36px);
  background: var(--theme-surface);
}
.help-article-meta {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--theme-muted);
  border-bottom: 1px solid var(--theme-line);
  padding-bottom: 14px;
}
.help-article-body {
  padding: 10px 0 20px;
  line-height: 1.75;
  font-size: 15px;
}
.help-article-body p {
  white-space: pre-wrap;
  margin: 20px 0;
}
.help-loading,
.help-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
  padding: 36px 20px;
  text-align: center;
}
.help-loading {
  flex-direction: row;
}
.help-empty h2 {
  font-size: 18px;
  margin: 0;
}
.help-empty p {
  margin: 0;
  font-size: 14px;
}
.help-spinner {
  animation: help-spin 1s linear infinite;
}
@keyframes help-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (max-width: 600px) {
  .help-page {
    padding-top: 12px;
  }
  .help-hero {
    padding: 26px 0;
  }
  .help-grid {
    grid-template-columns: 1fr;
    gap: 12px;
  }
  .help-card {
    padding: 20px;
  }
  .help-contact {
    align-items: flex-start;
    flex-direction: column;
    gap: 16px;
    padding: 20px;
  }
  .help-search {
    gap: 8px;
    padding-left: 12px;
  }
  .help-search > svg {
    display: none;
  }
  .help-toolbar {
    gap: 10px;
  }
  .help-toolbar nav button {
    padding: 8px 11px;
  }
  .help-category {
    width: 100%;
  }
  .help-category select {
    width: 100%;
  }
}
@media (prefers-reduced-motion: reduce) {
  .help-card {
    transition: none;
  }
  .help-spinner {
    animation: none;
  }
}
</style>
