<script setup lang="ts">
import AppSelect from './AppSelect.vue'
import { ref } from 'vue'
import type { BookmarkFolder, Post } from '../types'
import { api, errorMessage } from '../lib/api'
const props = defineProps<{ post: Post; folders: BookmarkFolder[] }>()
const emit = defineEmits<{ update: [post: Post] }>()
const busy = ref(false),
  error = ref('')
async function move(event: Event) {
  const input = event.target as HTMLSelectElement
  const target = input.value ? Number(input.value) : null
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    emit('update', await api.moveBookmark(props.post.id, target))
  } catch (cause) {
    error.value = errorMessage(cause)
    input.value = String(props.post.bookmarkFolderId ?? '')
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <div class="bookmark-mover">
    <label
      ><span>移动到</span
      ><AppSelect
        class="input"
        :value="String(post.bookmarkFolderId ?? '')"
        :disabled="busy"
        :aria-label="'移动收藏：' + (post.title || '这条日常')"
        @change="move"
      >
        <option value="">默认收藏</option>
        <option v-for="folder in folders" :key="folder.id" :value="String(folder.id)">
          {{ folder.name }}
        </option>
      </AppSelect></label
    >
    <p v-if="error" class="error-text" role="alert">{{ error }}</p>
  </div>
</template>
