<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { FolderPlus, Pencil, Trash2 } from '@lucide/vue'
import type { BookmarkFolder } from '../types'
import { api, errorMessage } from '../lib/api'
import { useSpaceStore } from '../stores/space'
import { useConfirmationStore } from '../stores/confirmation'
import FilterSelect from './FilterSelect.vue'
import BaseModal from './BaseModal.vue'
const props = defineProps<{ modelValue: string; sort: string }>()
const emit = defineEmits<{
  'update:modelValue': [value: string]
  'update:sort': [value: string]
  loaded: [folders: BookmarkFolder[]]
  changed: []
}>()
const space = useSpaceStore(),
  confirmation = useConfirmationStore()
const folders = ref<BookmarkFolder[]>([]),
  error = ref(''),
  loading = ref(false),
  busy = ref(false)
const editId = ref<number | 'new'>(),
  name = ref('')
const nameInput = ref<HTMLInputElement>()
const selected = computed(() =>
  folders.value.find((folder) => String(folder.id) === props.modelValue),
)
const options = computed(() => [
  { value: 'all', label: '全部收藏' },
  { value: '0', label: '默认收藏' },
  ...folders.value.map((folder) => ({ value: String(folder.id), label: folder.name })),
])
let serial = 0
async function load() {
  const id = ++serial
  loading.value = true
  try {
    const data = await api.bookmarkFolders()
    if (id !== serial) return
    folders.value = data
    emit('loaded', data)
    if (props.modelValue !== 'all' && props.modelValue !== '0' && !selected.value)
      emit('update:modelValue', 'all')
    error.value = ''
  } catch (cause) {
    if (id === serial) error.value = errorMessage(cause)
  } finally {
    if (id === serial) loading.value = false
  }
}
watch(() => space.refreshKey, load, { immediate: true })
onBeforeUnmount(() => {
  serial++
})
async function edit(id: number | 'new') {
  editId.value = id
  name.value = id === 'new' ? '' : (selected.value?.name ?? '')
  error.value = ''
  await nextTick()
  nameInput.value?.focus()
}
function cancelEdit() {
  editId.value = undefined
}
async function save() {
  if (busy.value || !name.value.trim() || editId.value === undefined) return
  busy.value = true
  try {
    const creating = editId.value === 'new'
    const folder = creating
      ? await api.createBookmarkFolder(name.value.trim())
      : await api.renameBookmarkFolder(editId.value as number, name.value.trim())
    await load()
    editId.value = undefined
    space.message(
      creating
        ? '收藏夹“' + folder.name + '”已创建，可在记录下方将收藏移入。'
        : '收藏夹名称已更新。',
    )
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}
async function remove() {
  if (!selected.value || busy.value) return
  const folder = selected.value
  if (
    !(await confirmation.ask({
      title: '删除“' + folder.name + '”？',
      message: '其中的收藏会移回默认收藏，原记录和收藏关系都会保留。',
      confirmLabel: '删除收藏夹',
      tone: 'danger',
    }))
  )
    return
  if (busy.value) return
  busy.value = true
  try {
    await api.deleteBookmarkFolder(folder.id)
    emit('update:modelValue', '0')
    await load()
    emit('changed')
    space.message('收藏夹已删除，内容已移回默认收藏。')
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <section
    class="bookmark-folders paper-panel"
    aria-label="个人收藏夹"
    :aria-busy="loading || busy"
  >
    <header class="bookmark-folders-heading">
      <div>
        <h2>我的收藏夹</h2>
        <p>把想重看的内容分开放好</p>
      </div>
      <button
        type="button"
        class="button bookmark-folder-add"
        :disabled="busy || loading"
        :aria-expanded="editId === 'new'"
        @click="edit('new')"
      >
        <FolderPlus :size="18" aria-hidden="true" />新建收藏夹
      </button>
    </header>
    <div class="bookmark-folder-tools">
      <FilterSelect
        :model-value="modelValue"
        label="选择收藏夹"
        :options="options"
        :disabled="busy || loading"
        @update:model-value="emit('update:modelValue', $event)"
      />
      <FilterSelect
        :model-value="sort"
        label="收藏排序"
        :options="[
          { value: 'savedNewest', label: '最近收藏优先' },
          { value: 'savedOldest', label: '最早收藏优先' },
          { value: 'newest', label: '最新发布优先' },
          { value: 'oldest', label: '最早发布优先' },
        ]"
        @update:model-value="emit('update:sort', $event)"
      />
    </div>
    <div v-if="selected" class="bookmark-folder-actions" role="group" aria-label="收藏夹管理">
      <template v-if="selected"
        ><button
          type="button"
          class="button button-small"
          aria-label="重命名收藏夹"
          :disabled="busy"
          @click="edit(selected.id)"
        >
          <Pencil :size="15" />重命名</button
        ><button
          type="button"
          class="button button-small"
          aria-label="删除收藏夹"
          :disabled="busy"
          @click="remove"
        >
          <Trash2 :size="15" />删除收藏夹
        </button></template
      >
    </div>
    <p v-if="error" class="error-text mt-3" role="alert">
      {{ error }}<button class="text-link ml-2" :disabled="loading" @click="load">重试</button>
    </p>
    <p class="field-hint mt-3">收藏夹仅自己可见。原记录失去访问权限后，这里也无法继续读取。</p>
  </section>
  <BaseModal
    class="bookmark-folder-modal"
    :open="editId !== undefined"
    :title="editId === 'new' ? '新建收藏夹' : '重命名收藏夹'"
    :busy="busy"
    @close="cancelEdit"
  >
    <form
      v-if="editId !== undefined"
      class="bookmark-folder-modal-form"
      :aria-busy="busy"
      @submit.prevent="save"
    >
      <label class="field">
        <span class="field-label">收藏夹名称</span>
        <input
          ref="nameInput"
          v-model="name"
          class="input"
          maxlength="40"
          required
          autofocus
          placeholder="例如：周末出游"
          :disabled="busy"
        />
      </label>
      <p class="field-hint">收藏夹仅自己可见，之后可在记录下方整理收藏。</p>
      <p v-if="error" class="error-text" role="alert">{{ error }}</p>
      <div class="bookmark-folder-modal-actions">
        <button class="button" type="button" :disabled="busy" @click="cancelEdit">取消</button>
        <button class="button button-primary" type="submit" :disabled="busy || !name.trim()">
          保存收藏夹
        </button>
      </div>
    </form>
  </BaseModal>
</template>
