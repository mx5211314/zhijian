<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import {
  listLocalDrafts,
  localDraftView,
  needsSync,
  removeLocalDraft,
  writingOwner,
  LOCAL_DRAFT_EVENT,
  type LocalDraft,
} from '../lib/local-drafts'
import { useSpaceStore } from '../stores/space'
import { useConfirmationStore } from '../stores/confirmation'
import { errorMessage } from '../lib/api'
const items = ref<LocalDraft[]>([]),
  error = ref('')
const space = useSpaceStore(),
  confirmation = useConfirmationStore()
let serial = 0
async function load() {
  const request = ++serial,
    owner = writingOwner()
  if (!owner) {
    items.value = []
    return
  }
  error.value = ''
  try {
    const drafts = await listLocalDrafts(owner.id)
    if (request === serial) items.value = drafts.filter(needsSync)
  } catch (cause) {
    error.value = errorMessage(cause)
  }
}
async function remove(item: LocalDraft) {
  const owner = writingOwner()
  if (
    !owner ||
    !(await confirmation.ask({
      title: '删除本机草稿？',
      message: '仅此设备的文字和待上传照片会被删除。',
      confirmLabel: '删除本机草稿',
      tone: 'danger',
    }))
  )
    return
  try {
    await removeLocalDraft(item.id, owner)
    await load()
  } catch (cause) {
    error.value = errorMessage(cause)
  }
}
void load()
window.addEventListener(LOCAL_DRAFT_EVENT, load)
window.addEventListener('storage', load)
onBeforeUnmount(() => {
  serial++
  window.removeEventListener(LOCAL_DRAFT_EVENT, load)
  window.removeEventListener('storage', load)
})
</script>
<template>
  <section aria-label="本机待同步草稿" class="mb-6">
    <p v-if="error" role="alert" class="error-text">{{ error }}</p>
    <button v-if="error" type="button" class="button mt-2" @click="load">重试读取本机草稿</button>
    <h2 v-if="items.length" class="text-base font-medium mb-3">
      本机待同步 · {{ items.length }} 份
    </h2>
    <article
      v-for="item in items"
      :key="item.id"
      class="paper-panel p-4 mb-3"
      :data-local-draft-id="item.id"
    >
      <h3>{{ item.content.title || '未完成的小事' }}</h3>
      <p class="post-text line-clamp-3 my-2">{{ item.content.body }}</p>
      <p class="field-hint">
        {{ item.mode === 'edit' ? '记录修改' : '本机草稿' }} · {{ item.photos.length }} 张待上传照片
        · {{ new Date(item.updatedAt).toLocaleString('zh-CN') }}
      </p>
      <div class="flex gap-2 mt-3">
        <button class="button button-primary" @click="space.openDraft(localDraftView(item))">
          恢复并继续写</button
        ><button class="button" @click="remove(item)">删除本机草稿</button>
      </div>
    </article>
  </section>
</template>
