<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ImagePlus, LoaderCircle, RotateCcw, ShieldCheck } from '@lucide/vue'
import { useAuthStore } from '../stores/auth'
import { useSpaceStore } from '../stores/space'
import { useConfirmationStore } from '../stores/confirmation'
import { api, errorMessage } from '../lib/api'
import { IMAGE_ACCEPT, prepareImageUpload } from '../lib/image-upload'
import BaseModal from './BaseModal.vue'
import { useSaveState } from '../composables/use-save-state'
import SaveFeedback from './SaveFeedback.vue'
import CoverPositionPreview from './CoverPositionPreview.vue'
import { coverPositionText } from '../lib/cover-position'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [] }>()
const auth = useAuthStore(),
  space = useSpaceStore(),
  confirmation = useConfirmationStore()
const file = ref<File>(),
  previewUrl = ref(''),
  uploadedId = ref<string>()
const input = ref<HTMLInputElement>(),
  position = ref(50),
  originalPosition = ref(50)
const removed = ref(false),
  busy = ref(false),
  error = ref('')
let serial = 0
const preview = computed(() =>
  removed.value
    ? '/images/forest.jpg'
    : previewUrl.value || auth.user?.profileCoverUrl || '/images/forest.jpg',
)
const changed = computed(
  () =>
    !!file.value ||
    (removed.value && !!auth.user?.profileCoverMediaId) ||
    position.value !== originalPosition.value,
)
const hasCustom = computed(
  () => !removed.value && (!!file.value || !!auth.user?.profileCoverMediaId),
)
function clearPhoto() {
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
  previewUrl.value = ''
  file.value = undefined
  uploadedId.value = undefined
}
watch(
  () => props.open,
  (open) => {
    serial++
    clearPhoto()
    removed.value = false
    error.value = ''
    if (open) position.value = originalPosition.value = auth.user?.profileCoverPosition ?? 50
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  serial++
  clearPhoto()
})
async function choose(event: Event) {
  const element = event.target as HTMLInputElement
  const selected = element.files?.[0]
  element.value = ''
  if (!selected || busy.value) return
  busy.value = true
  error.value = ''
  const request = ++serial
  try {
    const prepared = await prepareImageUpload(selected)
    if (request !== serial || !props.open) return
    clearPhoto()
    file.value = prepared
    previewUrl.value = URL.createObjectURL(prepared)
    removed.value = false
    position.value = 50
  } catch (cause) {
    if (request === serial) error.value = errorMessage(cause)
  } finally {
    if (request === serial) busy.value = false
  }
}
function restore() {
  if (busy.value) return
  clearPhoto()
  removed.value = true
  position.value = 50
  error.value = ''
}
async function close() {
  if (busy.value) return
  if (
    changed.value &&
    !(await confirmation.ask({
      title: '放弃封面修改？',
      message: '新封面和位置还没有保存，继续编辑可以保留它们。',
      confirmLabel: '放弃修改',
      cancelLabel: '继续编辑',
      tone: 'danger',
    }))
  )
    return
  emit('close')
}
async function save() {
  if (busy.value || !auth.user) return
  if (!saveState.start()) return
  busy.value = true
  error.value = ''
  try {
    if (!removed.value && file.value && !uploadedId.value)
      uploadedId.value = (await api.upload(file.value)).id
    if (!auth.user) return
    auth.user = await api.updateProfile({
      displayName: auth.user.displayName,
      bio: auth.user.bio,
      avatarColor: auth.user.avatarColor,
      cover: {
        mediaId: removed.value ? null : uploadedId.value || auth.user.profileCoverMediaId || null,
        position: position.value,
      },
    })
    saveState.succeed()
    emit('close')
    space.message('个人封面已保存')
    void space.changed()
  } catch (cause) {
    saveState.fail(cause)
    error.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}
const saveState = useSaveState({
  snapshot: () => JSON.stringify([position.value, removed.value, previewUrl.value]),
  active: () => props.open, busy, retry: save,
})
</script>

<template>
  <BaseModal :open="open" title="给自己的空间换张封面" :busy="busy" wide @close="close">
    <form :aria-busy="busy" @submit.prevent="save" class="space-y-4">
      <p class="field-hint">可以是喜欢的风景，也可以是一个想记住的瞬间。先看看效果，再保存。</p>
      <CoverPositionPreview v-model="position" class="personal-cover-preview" data-testid="personal-cover-preview"
        :src="preview" alt="个人封面预览" :disabled="busy || !open">
        <div class="personal-cover-preview-caption">
          <span>A LITTLE SPACE OF MY OWN</span><strong>{{ auth.user?.displayName }} 的空间</strong>
        </div>
      </CoverPositionPreview>
      <p class="field-hint">拖动调整位置，也可以用下方滑杆上下微调。</p>
      <div class="flex gap-3 flex-wrap items-center">
        <button type="button" class="button" :disabled="busy" @click="input?.click()">
          <LoaderCircle v-if="busy" :size="15" class="spinner" /><ImagePlus v-else :size="15" />{{
            hasCustom ? '更换封面照片' : '上传封面照片'
          }}
        </button>
        <input
          ref="input"
          type="file"
          class="hidden"
          tabindex="-1"
          :accept="IMAGE_ACCEPT"
          aria-label="选择个人封面照片"
          :disabled="busy"
          @change="choose"
        />
        <button
          v-if="hasCustom"
          type="button"
          class="text-link min-h-11"
          :disabled="busy"
          @click="restore"
        >
          <RotateCcw :size="14" />恢复默认森林
        </button>
      </div>
      <label class="field"
        ><span class="profile-field-heading"
          ><span class="field-label">调整个人封面显示位置</span></span
        >
        <input
          v-model.number="position"
          type="range"
          min="0"
          max="100"
          class="cover-position-range w-full accent-[var(--theme-focus)]"
          :aria-valuetext="coverPositionText(position)"
          :disabled="busy"
        />
        <span class="cover-position-directions" aria-hidden="true"><span>照片上部</span><span>照片下部</span></span>
      </label>
      <p class="profile-avatar-privacy">
        <ShieldCheck :size="13" />只有你和当前共同圈友可见，公开分享不展示个人封面。
      </p>
      <SaveFeedback :state="saveState" />
      <p v-if="error" class="error-text" role="alert">{{ error }}</p>
      <div class="modal-footer !justify-end">
        <button type="button" class="button" :disabled="busy" @click="close">取消</button
        ><button type="submit" class="button button-primary" :disabled="busy">
          <LoaderCircle v-if="busy" :size="14" class="spinner" />{{ saveState.label('保存封面') }}
        </button>
      </div>
    </form>
  </BaseModal>
</template>
