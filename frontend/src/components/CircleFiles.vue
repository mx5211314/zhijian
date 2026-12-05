<script setup lang="ts">
import AppSelect from './AppSelect.vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
  ArrowDownToLine,
  ArrowRight,
  FileText,
  FolderOpen,
  History,
  LoaderCircle,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
} from '@lucide/vue'
import { errorMessage } from '../lib/api'
import {
  fileLibrary,
  fileCategories,
  fileSize,
  libraryFileProblem,
  fileAccessLost,
  fileConflict,
  fileUncertain,
  LIBRARY_FILE_ACCEPT,
  type FileCategory,
  type FileMetadata,
  type FileReference,
  type LibraryFile,
  type LibraryDetail,
  type FileVersion,
} from '../lib/file-library'
import { fullDate } from '../lib/format'
import { randomUuid } from '../lib/crypto'
import { useConfirmationStore } from '../stores/confirmation'
import { useSpaceStore } from '../stores/space'
import BaseModal from './BaseModal.vue'
import LibraryReferencePicker from './LibraryReferencePicker.vue'
import '../styles/file-library.css'

const props = defineProps<{
  circleId: number
  archived?: boolean
  postId?: number
  activityId?: number
  compact?: boolean
  collapseEmpty?: boolean
}>()
const confirmation = useConfirmationStore(),
  space = useSpaceStore()
const items = ref<LibraryFile[]>([]),
  cursor = ref<number>(),
  loading = ref(false),
  error = ref(''),
  retryMore = ref(false)
const emptyCollapsed = computed(
  () =>
    props.compact && props.collapseEmpty && !loading.value && !error.value && !items.value.length,
)
const category = ref('all'),
  search = ref(''),
  selected = ref<number>(),
  detail = ref<LibraryDetail>(),
  opening = ref(false),
  detailError = ref('')
const editor = ref<'create' | 'edit' | 'version'>(),
  editingFile = ref<LibraryFile>(),
  busy = ref(false),
  formError = ref(''),
  downloading = ref(false)
const title = ref(''),
  description = ref(''),
  formCategory = ref<FileCategory>('REFERENCE'),
  note = ref(''),
  uploadFile = ref<File>()
const post = ref<FileReference | null>(null),
  activity = ref<FileReference | null>(null)
type PendingCreate = FileMetadata & { file: File; note: string; requestKey: string }
type PendingVersion = { file: File; note: string; revision: number; requestKey: string }
const pending = ref<PendingCreate | PendingVersion>()
let generation = 0,
  listSerial = 0,
  detailSerial = 0,
  controller: AbortController | undefined
let searchTimer: ReturnType<typeof setTimeout> | undefined
const editorTitle = computed(() =>
  editor.value === 'edit'
    ? '整理文件资料'
    : editor.value === 'version'
      ? '上传新版文件'
      : '保存一份文件',
)
function unavailable() {
  items.value = []
  cursor.value = undefined
  detail.value = undefined
  selected.value = undefined
  editor.value = undefined
  pending.value = undefined
}
async function load(more = false) {
  const current = generation,
    serial = ++listSerial
  loading.value = true
  error.value = ''
  retryMore.value = more
  try {
    const page = await fileLibrary.list(
      props.circleId,
      {
        category: category.value,
        search: search.value,
        cursor: more ? cursor.value : undefined,
        postId: props.postId,
        activityId: props.activityId,
      },
      controller?.signal,
    )
    if (current !== generation || serial !== listSerial) return
    items.value = more
      ? [...new Map([...items.value, ...page.items].map((item) => [item.id, item])).values()]
      : page.items
    cursor.value = page.nextCursor ?? undefined
  } catch (cause) {
    if (current !== generation || serial !== listSerial) return
    if (fileAccessLost(cause)) unavailable()
    error.value = errorMessage(cause)
  } finally {
    if (current === generation && serial === listSerial) loading.value = false
  }
}
async function open(id: number) {
  const current = generation,
    serial = ++detailSerial
  selected.value = id
  detail.value = undefined
  detailError.value = ''
  opening.value = true
  try {
    const result = await fileLibrary.detail(props.circleId, id, controller?.signal)
    if (current === generation && serial === detailSerial) detail.value = result
  } catch (cause) {
    if (current !== generation || serial !== detailSerial) return
    if (fileAccessLost(cause)) {
      unavailable()
      error.value = errorMessage(cause)
    } else detailError.value = errorMessage(cause)
  } finally {
    if (current === generation && serial === detailSerial) opening.value = false
  }
}
function closeDetail() {
  detailSerial++
  selected.value = undefined
  detail.value = undefined
  detailError.value = ''
  opening.value = false
}
function closeEditor() {
  editor.value = undefined
  pending.value = undefined
}
function start(mode: 'create' | 'edit' | 'version', file?: LibraryFile) {
  if (props.archived || busy.value) return
  closeDetail()
  editingFile.value = file
  editor.value = mode
  formError.value = ''
  pending.value = undefined
  title.value = file?.title ?? ''
  description.value = file?.description ?? ''
  formCategory.value = file?.category ?? 'REFERENCE'
  note.value = ''
  uploadFile.value = undefined
  post.value = file?.post ?? null
  activity.value = file?.activity ?? null
}
function choose(event: Event) {
  const input = event.target as HTMLInputElement,
    file = input.files?.[0]
  uploadFile.value = undefined
  formError.value = ''
  if (!file) return
  const problem = libraryFileProblem(file)
  if (problem) {
    formError.value = problem
    input.value = ''
    return
  }
  uploadFile.value = file
  if (editor.value === 'create' && !title.value)
    title.value = file.name.replace(/\.[^.]+$/, '').slice(0, 120)
}
async function submit() {
  if (busy.value || props.archived || !editor.value) return
  formError.value = ''
  const mode = editor.value,
    file = editingFile.value,
    current = generation
  if (!pending.value && mode !== 'edit' && !uploadFile.value) {
    formError.value = '请先选择文件。'
    return
  }
  if (!pending.value && mode === 'version' && !note.value.trim()) {
    formError.value = '请说明这次更新了什么，方便圈友辨认新版。'
    return
  }
  if (mode !== 'version' && !title.value.trim()) {
    formError.value = '请填写文件标题。'
    return
  }
  const metadata: FileMetadata = {
    title: title.value.trim(),
    description: description.value.trim(),
    category: formCategory.value,
    postId: props.postId ?? post.value?.id ?? null,
    activityId: props.activityId ?? activity.value?.id ?? null,
  }
  const data =
    mode === 'create'
      ? ((pending.value as PendingCreate | undefined) ?? {
          ...metadata,
          file: uploadFile.value!,
          note: note.value.trim(),
          requestKey: randomUuid(),
        })
      : mode === 'version'
        ? ((pending.value as PendingVersion | undefined) ?? {
            file: uploadFile.value!,
            note: note.value.trim(),
            revision: file!.revision,
            requestKey: randomUuid(),
          })
        : undefined
  busy.value = true
  try {
    const result =
      mode === 'create'
        ? await fileLibrary.create(props.circleId, data as PendingCreate)
        : mode === 'version'
          ? await fileLibrary.version(props.circleId, file!.id, data as PendingVersion)
          : await fileLibrary.edit(props.circleId, file!.id, {
              ...metadata,
              revision: file!.revision,
            })
    if (current !== generation) return
    pending.value = undefined
    editor.value = undefined
    await load()
    if (current === generation) await open(result.id)
  } catch (cause) {
    if (current !== generation) return
    if (fileAccessLost(cause)) {
      unavailable()
      error.value = errorMessage(cause)
      return
    }
    if (fileUncertain(cause) && data) {
      pending.value = data
      formError.value = '暂时无法确认上传结果。重试会核对同一次上传，不会重复创建版本。'
    } else if (fileConflict(cause) && file) {
      editor.value = undefined
      await load()
      if (current === generation) {
        await open(file.id)
        detailError.value = '文件已由其他人更新，请查看最新内容后再操作。'
      }
    } else {
      pending.value = undefined
      formError.value = errorMessage(cause)
    }
  } finally {
    if (current === generation) busy.value = false
  }
}
async function download(file: LibraryFile, version?: FileVersion) {
  if (downloading.value) return
  const current = generation
  downloading.value = true
  detailError.value = ''
  try {
    await fileLibrary.download(
      props.circleId,
      file.id,
      version?.filename ?? file.filename,
      version?.number,
      controller?.signal,
    )
  } catch (cause) {
    if (current !== generation) return
    if (fileAccessLost(cause)) {
      unavailable()
      error.value = '文件已不可访问，请刷新圈子后重试。'
    } else detailError.value = '下载失败，请稍后重试。'
  } finally {
    if (current === generation) downloading.value = false
  }
}
async function remove(file: LibraryFile) {
  const current = generation
  if (
    !(await confirmation.ask({
      title: '移除这份文件？',
      message: '文件和所有历史版本会从圈内资料库及关联内容中移除。',
      confirmLabel: '移除文件',
      tone: 'danger',
    })) ||
    current !== generation ||
    props.archived ||
    busy.value
  )
    return
  busy.value = true
  try {
    await fileLibrary.remove(props.circleId, file.id, file.revision)
    if (current === generation) {
      closeDetail()
      await load()
    }
  } catch (cause) {
    if (current !== generation) return
    if (fileAccessLost(cause)) {
      unavailable()
      error.value = errorMessage(cause)
    } else if (fileConflict(cause)) {
      await open(file.id)
      if (current === generation) detailError.value = '文件已更新，请确认最新内容后再移除。'
    } else detailError.value = errorMessage(cause)
  } finally {
    if (current === generation) busy.value = false
  }
}
function openReference(reference: FileReference) {
  closeDetail()
  if (reference.kind === 'post') space.postId = reference.id
  else window.location.assign(`/circles/${props.circleId}?tab=activities&activity=${reference.id}`)
}
function reset() {
  generation++
  listSerial++
  detailSerial++
  controller?.abort()
  controller = new AbortController()
  clearTimeout(searchTimer)
  unavailable()
  error.value = ''
  loading.value = false
  busy.value = false
  downloading.value = false
  opening.value = false
}
watch(
  [() => props.circleId, () => props.postId, () => props.activityId],
  () => {
    reset()
    void load()
  },
  { immediate: true },
)
watch([category, search], () => {
  listSerial++
  items.value = []
  cursor.value = undefined
  error.value = ''
  loading.value = true
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => void load(), 250)
})
watch(
  () => props.archived,
  (archived) => {
    if (archived && !busy.value) {
      editor.value = undefined
      pending.value = undefined
    }
  },
)
onBeforeUnmount(reset)
</script>

<template>
  <section
    class="circle-files"
    :class="{ 'library-compact': compact, 'library-empty-collapsed': emptyCollapsed }"
    :aria-label="compact ? '关联文件资料' : '圈内文件资料库'"
  >
    <details v-if="emptyCollapsed" class="library-empty-actions">
      <summary>{{ archived ? '相关文件 · 暂无文件' : '添加文件' }}</summary>
      <p class="field-hint">{{ archived ? '圈子已归档，现有资料仍可查看。' : '把行程、票据或其他资料放在这条记录旁边。' }}</p>
      <button v-if="!archived" type="button" class="button" @click="start('create')"><Plus :size="16" />选择一份文件</button>
    </details>
    <div v-else class="library-heading">
      <div>
        <p v-if="!compact" class="library-eyebrow">下次要找的时候，就在这里</p>
        <h2>
          <FolderOpen :size="compact ? 17 : 23" />{{ compact ? '相关文件' : '圈内文件资料库' }}
        </h2>
        <span v-if="emptyCollapsed" class="library-empty-label">暂无文件</span>
        <p v-if="!compact" class="field-hint">行程、攻略、票据与资料，和圈友一起收好。</p>
      </div>
      <button
        v-if="!archived"
        type="button"
        class="button"
        :class="{ 'button-primary': !compact }"
        @click="start('create')"
      >
        <Plus :size="16" />{{ compact ? '添加文件' : '上传文件' }}
      </button>
    </div>
    <div v-if="!compact" class="library-toolbar">
      <div class="library-categories" aria-label="文件分类">
        <button
          type="button"
          :class="{ selected: category === 'all' }"
          :aria-pressed="category === 'all'"
          @click="category = 'all'"
        >
          全部
        </button>
        <button
          v-for="(label, key) in fileCategories"
          :key="key"
          type="button"
          :class="{ selected: category === key }"
          :aria-pressed="category === key"
          @click="category = key"
        >
          {{ label }}
        </button>
      </div>
      <label class="library-search"
        ><Search :size="16" /><span class="sr-only">搜索文件标题</span
        ><input v-model="search" type="search" maxlength="100" placeholder="找一份文件…"
      /></label>
    </div>
    <p v-if="error" role="alert" class="error-text">
      {{ error }}
      <button type="button" class="text-link" :disabled="loading" @click="load(retryMore)">
        重新加载
      </button>
    </p>
    <p :aria-busy="loading" v-if="loading" role="status" class="library-loading">
      <LoaderCircle class="spinner" :size="17" />正在整理资料…
    </p>
    <div class="library-list">
      <button
        v-for="file in items"
        :key="file.id"
        type="button"
        class="library-card paper-panel"
        :aria-label="'查看文件：' + file.title"
        @click="open(file.id)"
      >
        <span class="library-file-icon"
          ><FileText :size="25" /><small>{{
            file.filename.split('.').pop()?.toUpperCase()
          }}</small></span
        >
        <span class="library-card-body"
          ><span class="library-card-top"
            ><strong>{{ file.title }}</strong
            ><span v-if="file.currentVersion > 1" class="library-version"
              >已更新 · 第 {{ file.currentVersion }} 版</span
            ></span
          >
          <span v-if="file.description && !compact" class="library-description">{{
            file.description
          }}</span>
          <span class="library-file-meta"
            >{{ fileCategories[file.category] }}<span>·</span>{{ fileSize(file.size) }}<span>·</span
            >{{ fullDate(file.updatedAt) }}</span
          >
          <span v-if="file.note && !compact" class="library-note">更新：{{ file.note }}</span>
          <span v-if="!compact && (file.post || file.activity)" class="library-card-links">{{
            [
              file.post ? '记录 · ' + file.post.title : '',
              file.activity ? '活动 · ' + file.activity.title : '',
            ]
              .filter(Boolean)
              .join(' / ')
          }}</span> </span
        ><ArrowRight v-if="!compact" :size="17" class="library-card-arrow" aria-hidden="true" />
      </button>
    </div>
    <div v-if="!loading && !error && !items.length && !emptyCollapsed" class="library-empty">
      <FolderOpen v-if="!compact" :size="35" />
      <h3>
        {{
          compact
            ? '还没有关联文件'
            : search || category !== 'all'
              ? '没有找到匹配的文件'
              : '把常用的资料，留在圈子里'
        }}
      </h3>
      <p>
        {{
          compact
            ? '添加文件后，圈友就能在这里找到。'
            : '每份文件都有版本记录，更新时也能看清改了什么。'
        }}
      </p>
    </div>
    <button
      v-if="cursor"
      type="button"
      class="button library-more"
      :disabled="loading"
      @click="load(true)"
    >
      查看更多文件
    </button>
    <p v-if="!compact" class="library-footer">
      仅圈内成员可读 · 单文件 8 MB 以内{{ archived ? ' · 圈子已归档，资料只读' : '' }}
    </p>
  </section>
  <BaseModal
    :open="selected !== undefined"
    title="文件详情与版本"
    :busy="busy || downloading"
    @close="closeDetail"
  >
    <p v-if="opening" role="status" class="library-loading">
      <LoaderCircle class="spinner" :size="18" />正在读取文件…
    </p>
    <p v-if="detailError" role="alert" class="error-text">
      {{ detailError }}
      <button v-if="!detail && selected" type="button" class="text-link" @click="open(selected)">
        重试
      </button>
    </p>
    <div v-if="detail" class="library-detail">
      <div class="library-detail-title">
        <FileText :size="30" />
        <div>
          <h3>{{ detail.file.title }}</h3>
          <p>
            {{ fileCategories[detail.file.category] }} · {{ fileSize(detail.file.size) }} · v{{
              detail.file.currentVersion
            }}
            最新版
          </p>
        </div>
      </div>
      <p v-if="detail.file.description" class="library-detail-description">
        {{ detail.file.description }}
      </p>
      <div class="library-detail-links">
        <button
          v-for="reference in [detail.file.post, detail.file.activity].filter(
            (item): item is FileReference => !!item,
          )"
          :key="reference.kind + reference.id"
          type="button"
          class="text-link"
          :disabled="busy || downloading"
          @click="openReference(reference)"
        >
          {{ reference.kind === 'post' ? '查看记录' : '查看活动' }}：{{ reference.title }}
        </button>
      </div>
      <div class="library-actions">
        <button
          type="button"
          class="button button-primary"
          :disabled="busy || downloading"
          @click="download(detail.file)"
        >
          <ArrowDownToLine :size="16" />{{ downloading ? '正在下载…' : '下载最新版' }}
        </button>
        <template v-if="detail.file.canManage && !archived"
          ><button
            type="button"
            class="button"
            :disabled="busy || downloading"
            @click="start('version', detail.file)"
          >
            <Upload :size="16" />上传新版</button
          ><button
            type="button"
            class="button"
            :disabled="busy || downloading"
            @click="start('edit', detail.file)"
          >
            <Pencil :size="15" />整理资料
          </button></template
        >
      </div>
      <h4 class="library-history-title"><History :size="17" />版本记录</h4>
      <ol class="library-history">
        <li v-for="version in detail.versions" :key="version.number">
          <div>
            <strong
              >v{{ version.number
              }}<span v-if="version.number === detail.file.currentVersion" class="library-version"
                >最新</span
              ></strong
            ><time>{{ fullDate(version.createdAt) }}</time>
          </div>
          <p class="library-history-note">{{ version.note || '首次上传' }}</p>
          <p class="library-file-meta">{{ version.filename }} · {{ fileSize(version.size) }}</p>
          <button
            type="button"
            class="text-link"
            :disabled="busy || downloading"
            :aria-label="'下载 v' + version.number"
            @click="download(detail.file, version)"
          >
            下载此版本
          </button>
        </li>
      </ol>
      <button
        v-if="detail.file.canManage && !archived"
        type="button"
        class="text-link library-remove"
        :disabled="busy || downloading"
        @click="remove(detail.file)"
      >
        <Trash2 :size="14" />移除文件
      </button>
    </div>
  </BaseModal>
  <BaseModal :open="!!editor" :title="editorTitle" :busy="busy" @close="closeEditor">
    <form :aria-busy="busy" class="library-form" @submit.prevent="submit">
      <fieldset class="library-form" :disabled="busy || !!pending">
        <template v-if="editor !== 'version'"
          ><label class="field"
            ><span class="field-label">文件标题</span
            ><input
              v-model="title"
              class="input"
              maxlength="120"
              required
              placeholder="比如：周末出游行程"
          /></label>
          <label class="field"
            ><span class="field-label">文件分类</span
            ><AppSelect v-model="formCategory" class="input">
              <option v-for="(label, key) in fileCategories" :key="key" :value="key">
                {{ label }}
              </option>
            </AppSelect></label
          >
          <label class="field"
            ><span class="field-label">资料说明（可选）</span
            ><textarea
              v-model="description"
              class="input"
              rows="2"
              maxlength="2000"
              placeholder="这份资料什么时候会用到？"
            /></label
        ></template>
        <template v-if="editor !== 'edit'"
          ><label class="field"
            ><span class="field-label">{{
              editor === 'version' ? '选择新版文件' : '选择文件'
            }}</span
            ><input
              :key="editor"
              class="input library-file-input"
              type="file"
              :aria-label="editor === 'version' ? '选择新版文件' : '选择文件'"
              :accept="LIBRARY_FILE_ACCEPT"
              required
              @change="choose"
            /><span class="field-hint"
              >PDF、Office 文档、OpenDocument 或 UTF-8 文本，最多 8 MB。</span
            ></label
          >
          <label class="field"
            ><span class="field-label">{{
              editor === 'version' ? '本次更新说明' : '首版说明（可选）'
            }}</span
            ><textarea
              v-model="note"
              class="input"
              rows="2"
              maxlength="1000"
              :required="editor === 'version'"
              placeholder="比如：调整了集合时间，补充返程安排"
            />
          </label>
          <p v-if="editor === 'version'" class="field-hint">
            当前 v{{ editingFile?.currentVersion }} 将保留。新文件保存为 v{{
              (editingFile?.currentVersion ?? 0) + 1
            }}，圈友默认下载新版。
          </p></template
        >
        <template v-if="editor !== 'version'"
          ><LibraryReferencePicker
            v-if="!postId"
            v-model="post"
            :circle-id="circleId"
            kind="post"
            :disabled="busy || !!pending"
            @unavailable="unavailable"
          /><LibraryReferencePicker
            v-if="!activityId"
            v-model="activity"
            :circle-id="circleId"
            kind="activity"
            :disabled="busy || !!pending"
            @unavailable="unavailable"
          />
          <p v-if="compact" class="field-hint">
            会自动关联当前{{ postId ? '记录' : '活动' }}。
          </p></template
        >
      </fieldset>
      <p v-if="formError" class="error-text" role="alert">{{ formError }}</p>
      <div class="library-form-actions">
        <button type="button" class="button" :disabled="busy" @click="closeEditor">取消</button
        ><button type="submit" class="button button-primary" :disabled="busy || archived">
          <LoaderCircle v-if="busy" class="spinner" :size="15" />{{
            pending
              ? '重试并核对上传结果'
              : editor === 'edit'
                ? '保存整理'
                : editor === 'version'
                  ? '保存新版'
                  : '保存文件'
          }}
        </button>
      </div>
    </form>
  </BaseModal>
</template>
