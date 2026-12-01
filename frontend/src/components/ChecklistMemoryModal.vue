<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { ImagePlus, LoaderCircle } from '@lucide/vue'
import BaseModal from './BaseModal.vue'
import DatePicker from './DatePicker.vue'
import PhotoOrganizer from './PhotoOrganizer.vue'
import { api, errorMessage } from '../lib/api'
import { IMAGE_ACCEPT } from '../lib/image-upload'
import {
  checklists,
  checklistAccessLost,
  checklistConflict,
  checklistDateValid,
  checklistMemoryDate,
  checklistCaptions,
  type ChecklistItem,
  type ChecklistMemoryResult,
} from '../lib/checklists'
import { useConfirmationStore } from '../stores/confirmation'
import type { Media } from '../types'
const props = defineProps<{ circleId: number; item?: ChecklistItem }>()
const emit = defineEmits<{
  close: []
  saved: [result: ChecklistMemoryResult]
  unavailable: []
  conflict: []
}>()
const title = ref(''),
  body = ref(''),
  location = ref(''),
  occurredOn = ref(''),
  images = ref<Media[]>([])
const error = ref(''),
  busy = ref(false),
  uploading = ref(false),
  confirmed = ref(false),
  blocked = ref(false)
const confirmation = useConfirmationStore()
let generation = 0
watch(
  [() => props.circleId, () => props.item],
  () => {
    generation++
    title.value = props.item?.title ?? ''
    body.value = ''
    location.value = ''
    occurredOn.value = props.item ? checklistMemoryDate(props.item) : ''
    images.value = []
    error.value = ''
    busy.value = uploading.value = confirmed.value = blocked.value = false
  },
  { immediate: true },
)
onBeforeUnmount(() => generation++)
async function close() {
  if (busy.value || uploading.value) return
  if (
    (body.value || images.value.length) &&
    !(await confirmation.ask({
      title: '先关闭留念？',
      message: '未发布的感想和照片选择会清空。事项仍保留已完成状态。',
      confirmLabel: '关闭留念',
    }))
  )
    return
  emit('close')
}
async function upload(event: Event) {
  const input = event.target as HTMLInputElement,
    files = Array.from(input.files ?? [])
  input.value = ''
  if (uploading.value || busy.value || blocked.value) return
  const current = generation
  uploading.value = true
  error.value = ''
  const failures: string[] = []
  for (const file of files) {
    if (current !== generation || images.value.length >= 6) break
    try {
      const image = await api.upload(file)
      if (current === generation) images.value.push(image)
    } catch (cause) {
      if (current !== generation) return
      failures.push(file.name + '：' + errorMessage(cause))
      if (checklistAccessLost(cause)) {
        blocked.value = true
        emit('unavailable')
        break
      }
    }
  }
  if (current === generation) {
    error.value = failures.join('；')
    uploading.value = false
  }
}
async function save() {
  if (busy.value || uploading.value || blocked.value || !props.item) return
  if (
    !title.value.trim() ||
    !body.value.trim() ||
    !confirmed.value ||
    !checklistDateValid(occurredOn.value, false)
  ) {
    error.value = '请填写标题、感想和有效日期，并确认发布到当前圈子。'
    return
  }
  const current = generation,
    item = props.item
  busy.value = true
  error.value = ''
  try {
    const result = await checklists.memory(props.circleId, item.listId, item.id, {
      revision: item.revision,
      title: title.value.trim(),
      body: body.value.trim(),
      occurredOn: occurredOn.value,
      location: location.value.trim(),
      mediaIds: images.value.map((image) => image.id),
      mediaCaptions: checklistCaptions(images.value),
    })
    if (current === generation) emit('saved', result)
  } catch (cause) {
    if (current !== generation) return
    error.value = errorMessage(cause)
    if (checklistAccessLost(cause)) {
      images.value = []
      blocked.value = true
      emit('unavailable')
    }
    if (checklistConflict(cause)) {
      blocked.value = true
      emit('conflict')
    }
  } finally {
    if (current === generation) busy.value = false
  }
}
</script>
<template>
  <BaseModal :open="!!item" title="把完成的事，留下来" :busy="busy || uploading" @close="close">
    <form :aria-busy="busy || uploading" class="space-y-4 checklist-memory-form" @submit.prevent="save">
      <fieldset class="space-y-4" :disabled="busy || uploading || blocked">
        <p class="field-hint">
          这件事已经完成。写下当时的感想，也可以添几张照片，手动留成圈子里的共同回忆。
        </p>
        <label class="field"
          ><span class="field-label">回忆标题</span
          ><input v-model="title" class="input" maxlength="100" required
        /></label>
        <label class="field"
          ><span class="field-label">完成后的感想</span
          ><textarea
            v-model="body"
            class="input"
            rows="5"
            maxlength="10000"
            placeholder="终于一起做到了，记住此刻吧。"
            required
          />
        </label>
        <DatePicker
          v-model="occurredOn"
          label="留念日期"
          min="2000-01-01"
          max="2100-12-31"
          :disabled="busy || uploading || blocked"
        />
        <label class="field"
          ><span class="field-label">地点（选填）</span
          ><input v-model="location" class="input" maxlength="80"
        /></label>
        <label v-if="images.length < 6" class="button checklist-upload"
          ><ImagePlus :size="16" />添加留念照片（{{ images.length }}/6）<input
            class="sr-only"
            type="file"
            :accept="IMAGE_ACCEPT"
            multiple
            aria-label="添加留念照片"
            @change="upload"
        /></label>
        <PhotoOrganizer v-model="images" :context-key="circleId + ':' + item?.id" :disabled="busy || uploading || blocked" />
        <label class="checklist-publish-confirm"
          ><input
            v-model="confirmed"
            type="checkbox"
          />我确认将这份感想和照片发布为当前圈子的共同回忆，圈内成员可见。</label
        >
        <div class="flex justify-end gap-2">
          <button class="button" type="button" @click="close">先不发布</button
          ><button class="button button-primary" type="submit">
            <LoaderCircle v-if="busy" :size="15" class="spinner" />发布共同回忆
          </button>
        </div>
      </fieldset>
      <p :aria-busy="uploading" v-if="uploading" class="field-hint" role="status">正在处理照片…</p>
      <p v-if="error" class="error-text" role="alert">{{ error }}</p>
      <button v-if="blocked" type="button" class="button" @click="emit('close')">
        返回并刷新事项
      </button>
    </form>
  </BaseModal>
</template>
