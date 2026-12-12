<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Copy, ExternalLink, LoaderCircle, Share2 } from '@lucide/vue'
import BaseModal from './BaseModal.vue'
import PublicPostBody from './PublicPostBody.vue'
import DiscoveryConsent from './DiscoveryConsent.vue'
import CopyGuidance from './CopyGuidance.vue'
import { api, errorMessage } from '../lib/api'
import { useSpaceStore } from '../stores/space'
import type { PublicationOptions, PublicationStatus } from '../types'
import { copyText } from '../lib/clipboard'
const space = useSpaceStore()
const status = ref<PublicationStatus>()
const options = ref<PublicationOptions>({
  includeTime: false,
  includeLocation: false,
  includeLink: false,
})
const confirmed = ref(false)
const busy = ref(false)
const loading = ref(false)
const error = ref('')
const manualCopy = ref(false)
const shareInput = ref<HTMLInputElement>()
let request = 0
const retryKey = ref(0)
const url = computed(() =>
  status.value?.path ? new URL(status.value.path, window.location.origin).href : '',
)
const preview = computed(() => {
  const post = status.value?.preview
  if (!post) return
  return {
    ...post,
    occurredOn: options.value.includeTime ? post.occurredOn : undefined,
    timeLabel: options.value.includeTime ? post.timeLabel : '',
    location: options.value.includeLocation ? post.location : '',
    linkUrl: options.value.includeLink ? post.linkUrl : '',
  }
})
const changed = computed(
  () => !!status.value && JSON.stringify(options.value) !== JSON.stringify(status.value.options),
)
watch(url, () => {
  manualCopy.value = false
})
watch(
  options,
  () => {
    confirmed.value = false
  },
  { deep: true },
)
watch(
  [() => space.publicationPostId, retryKey],
  async ([id]) => {
    const serial = ++request
    status.value = undefined
    confirmed.value = false
    error.value = ''
    manualCopy.value = false
    loading.value = !!id
    if (!id) return
    try {
      const next = await api.publication(id)
      if (serial === request) {
        status.value = next
        options.value = { ...next.options }
      }
    } catch (cause) {
      if (serial === request) error.value = errorMessage(cause)
    } finally {
      if (serial === request) loading.value = false
    }
  },
  { immediate: true, flush: 'sync' },
)
async function publish() {
  const id = space.publicationPostId
  if (!id || !status.value?.eligible || !confirmed.value || busy.value) return
  busy.value = true
  error.value = ''
  try {
    status.value = await api.publishPublic(id, status.value.revision, options.value)
    confirmed.value = false
    space.message('公开链接已生成，持链接的人无需账号即可查看；原记录范围保持不变。')
  } catch (cause) {
    error.value = errorMessage(cause)
    // 冲突后关闭确认入口，必须重新打开实际预览。
    status.value = undefined
  } finally {
    busy.value = false
  }
}
async function revoke() {
  const id = space.publicationPostId
  if (!id || busy.value) return
  busy.value = true
  error.value = ''
  try {
    await api.revokePublication(id)
    // 即使后续刷新失败，也先清除已经撤回的链接。
    status.value = undefined
    status.value = await api.publication(id)
    options.value = { ...status.value.options }
    confirmed.value = false
    space.message('已撤回，旧链接和图片地址已停止提供内容。')
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}
async function copy() {
  error.value = ''
  manualCopy.value = false
  try {
    if (await copyText(url.value)) {
      space.message('已复制公开链接')
      return
    }
    shareInput.value?.focus()
    shareInput.value?.select()
    manualCopy.value = true
  } catch {
    shareInput.value?.focus()
    shareInput.value?.select()
    manualCopy.value = true
  }
}
</script>

<template>
  <BaseModal
    :open="!!space.publicationPostId"
    title="创建公开链接 · 持链接的人可查看"
    wide
    :busy="busy"
    @close="space.publicationPostId = undefined"
  >
    <p :aria-busy="loading" role="status" v-if="loading" class="loading">
      <LoaderCircle :size="18" class="spinner" />正在检查分享范围…
    </p>
    <p v-if="error" role="alert" class="error-text mb-4">{{ error }}</p>
    <button
      v-if="error && !status"
      type="button"
      class="button mb-4"
      :disabled="loading || busy"
      @click="retryKey++"
    >
      重新加载分享预览
    </button>
    <template v-if="status">
      <p v-if="!status.eligible" class="field-hint">{{ status.reason }}</p>
      <template v-else>
        <p class="text-sm leading-7 text-[var(--theme-ink)]">
          包括圈外的人：持链接者无需账号即可阅读下面的内容和照片。原记录仍按原范围可见；公开链接提供独立的公开版本，不展示圈子、成员和评论。
        </p>
        <fieldset class="grid gap-3 my-5 text-sm text-[var(--theme-ink)]" :disabled="busy">
          <legend class="field-label mb-2">这次还要分享哪些信息？</legend>
          <label class="flex items-center gap-2 min-h-11"
            ><input v-model="options.includeTime" type="checkbox" />发生时间</label
          >
          <label class="flex items-center gap-2 min-h-11"
            ><input v-model="options.includeLocation" type="checkbox" />地点</label
          >
          <label class="flex items-center gap-2 min-h-11"
            ><input v-model="options.includeLink" type="checkbox" />外部链接</label
          >
        </fieldset>
        <section
          v-if="preview"
          class="rounded-xl border border-[var(--theme-line)] p-4 sm:p-6"
          aria-label="访客看到的内容"
        >
          <p class="field-hint mb-5">访客预览</p>
          <PublicPostBody :post="preview" />
        </section>
        <p class="field-hint my-4 leading-6">
          请确认正文、昵称和照片没有泄露朋友隐私。公开内容可能被保存，撤回无法收回已保存的副本。账号屏蔽无法阻止对方退出登录后查看公开链接。编辑记录后链接会撤回，需要重新分享。
        </p>
        <div v-if="url" class="rounded-xl bg-[var(--theme-surface-soft)] p-4 my-4">
          <label class="field"
            ><span class="field-label">公开链接</span
            ><input
              ref="shareInput"
              :value="url"
              class="input"
              readonly
              @focus="($event.target as HTMLInputElement).select()"
          /></label>
          <div class="flex flex-wrap gap-3 mt-3">
            <button class="button button-small" :disabled="busy" @click="copy">
              <Copy :size="14" />复制链接
            </button>
            <a
              :href="status.path"
              target="_blank"
              rel="noopener noreferrer"
              class="button button-small"
              ><ExternalLink :size="14" />打开分享页</a
            >
            <button class="button button-small ml-auto" :disabled="busy" @click="revoke">
              撤回分享
            </button>
          </div>
          <CopyGuidance v-if="manualCopy" />
        </div>
        <DiscoveryConsent
          v-if="space.publicationPostId"
          :post-id="space.publicationPostId"
          :revision="status.revision"
          :active="status.active && !changed"
        />
        <template v-if="!status.active || changed">
          <label class="flex items-start gap-3 text-sm leading-6 text-[var(--theme-ink)] py-3"
            ><input
              v-model="confirmed"
              type="checkbox"
              class="mt-1.5"
              :disabled="busy"
            />我已检查正文和照片，确认可向持链接的人公开</label
          >
          <p v-if="status.active && changed" class="field-hint">
            更新后旧链接会失效，请重新复制新链接。
          </p>
          <div class="modal-footer !justify-end">
            <button class="button button-primary" :disabled="!confirmed || busy" @click="publish">
              <LoaderCircle v-if="busy" :size="14" class="spinner" /><Share2 v-else :size="14" />{{
                status.active ? '确认更新公开链接' : '确认并创建公开链接'
              }}
            </button>
          </div>
        </template>
      </template>
    </template>
  </BaseModal>
</template>
