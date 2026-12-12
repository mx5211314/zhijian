<script setup lang="ts">
import { computed, ref } from 'vue'
import { Check, ImagePlus, LoaderCircle, RotateCcw } from '@lucide/vue'
import { api, errorMessage } from '../lib/api'
import { IMAGE_ACCEPT } from '../lib/image-upload'
import { coverUrl } from '../lib/format'
import { circleThemes, circleThemeStyle } from '../lib/circle-appearance'
import type { CircleAppearance } from '../types'
import CoverPositionPreview from './CoverPositionPreview.vue'
import { coverPositionText } from '../lib/cover-position'

const props = defineProps<{
  coverKey: string
  modelValue: CircleAppearance
  name?: string
  disabled?: boolean
}>()
const emit = defineEmits<{
  'update:coverKey': [value: string]
  'update:modelValue': [value: CircleAppearance]
  busy: [value: boolean]
}>()
const uploading = ref(false),
  error = ref(''),
  input = ref<HTMLInputElement>()
const covers = [
  { key: 'mountain', label: '山野' },
  { key: 'coast', label: '海岸' },
  { key: 'forest', label: '森林' },
  { key: 'table', label: '相聚' },
  { key: 'night', label: '夜色' },
  { key: 'city', label: '城市' },
]
const preview = computed(() =>
  props.modelValue.mediaId ? '/api/media/' + props.modelValue.mediaId : coverUrl(props.coverKey),
)
function change(value: Partial<CircleAppearance>) {
  emit('update:modelValue', { ...props.modelValue, ...value })
}
function preset(key: string) {
  emit('update:coverKey', key)
  change({ mediaId: undefined })
}
async function upload(event: Event) {
  const element = event.target as HTMLInputElement
  const file = element.files?.[0]
  element.value = ''
  if (!file || props.disabled || uploading.value) return
  error.value = ''
  uploading.value = true
  emit('busy', true)
  try {
    const media = await api.upload(file)
    change({ mediaId: media.id, position: 50 })
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    uploading.value = false
    emit('busy', false)
  }
}
</script>
<template>
  <section class="space-y-4" aria-label="圈子外观" :style="circleThemeStyle(modelValue.theme)">
    <div class="flex flex-wrap justify-between items-center gap-3">
      <div>
        <h3 class="field-label">给你们的故事，一张自己的封面</h3>
        <p class="field-hint mt-1">可以是一张合照，也可以是你们都记得的地方。</p>
      </div>
      <button
        type="button"
        class="button button-small"
        :disabled="disabled || uploading"
        @click="input?.click()"
      >
        <LoaderCircle v-if="uploading" :size="14" class="spinner" /><ImagePlus
          v-else
          :size="14"
        />{{ uploading ? '正在上传…' : modelValue.mediaId ? '换一张照片' : '上传自己的封面' }}
      </button>
      <input
        ref="input"
        class="sr-only"
        type="file"
        :accept="IMAGE_ACCEPT"
        aria-label="上传圈子封面照片"
        :disabled="disabled || uploading"
        @change="upload"
      />
    </div>
    <CoverPositionPreview class="appearance-preview" data-testid="circle-cover-preview"
      :src="preview" alt="圈子封面预览" :model-value="modelValue.position"
      :disabled="disabled || uploading" @update:model-value="change({ position: $event })">
      <div class="appearance-preview-overlay">
        <span class="appearance-preview-kicker">OUR LITTLE WORLD</span>
        <h3>{{ name?.trim() || '属于我们的地方' }}</h3>
        <span>{{ circleThemes.find((item) => item.key === modelValue.theme)?.label }}</span>
      </div>
    </CoverPositionPreview>
    <p class="field-hint">拖动调整位置，也可以用下方滑杆上下微调。</p>
    <label class="field"
      ><span class="field-label flex justify-between gap-2"
        >调整封面显示位置</span
      ><input
        type="range"
        min="0"
        max="100"
        :value="modelValue.position"
        :aria-valuetext="coverPositionText(modelValue.position)"
        :disabled="disabled || uploading"
        class="cover-position-range w-full accent-[var(--theme-focus)]"
        @input="change({ position: Number(($event.target as HTMLInputElement).value) })"
      /><span class="cover-position-directions" aria-hidden="true"><span>照片上部</span><span>照片下部</span></span></label
    >
    <fieldset>
      <legend class="field-label mb-2">选一种属于你们的氛围</legend>
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <button
          v-for="theme in circleThemes"
          :key="theme.key"
          type="button"
          class="appearance-theme"
          :aria-label="theme.label + '主题'"
          :aria-pressed="modelValue.theme === theme.key"
          :disabled="disabled || uploading"
          :style="{
            background: theme.background,
            color: theme.color,
            borderColor: modelValue.theme === theme.key ? theme.color : 'transparent',
          }"
          @click="change({ theme: theme.key })"
        >
          <span :style="{ background: theme.color }" class="size-2.5 rounded-full" />{{ theme.label
          }}<Check v-if="modelValue.theme === theme.key" :size="12" />
        </button>
      </div>
    </fieldset>
    <details class="rounded-xl border border-[var(--theme-line)] p-3">
      <summary class="text-xs text-[var(--theme-ink)] cursor-pointer">或从默认风景里挑一张</summary>
      <div class="cover-picker mt-3">
        <button
          v-for="cover in covers"
          :key="cover.key"
          type="button"
          :class="{ selected: !modelValue.mediaId && coverKey === cover.key }"
          :aria-label="cover.label + '封面'"
          :aria-pressed="!modelValue.mediaId && coverKey === cover.key"
          :disabled="disabled || uploading"
          @click="preset(cover.key)"
        >
          <img :src="coverUrl(cover.key)" :alt="cover.label" /><span
            >{{ cover.label
            }}<Check v-if="!modelValue.mediaId && coverKey === cover.key" :size="10"
          /></span>
        </button>
      </div>
    </details>
    <button
      v-if="modelValue.mediaId"
      type="button"
      class="text-link text-xs"
      :disabled="disabled || uploading"
      @click="change({ mediaId: undefined, position: 50 })"
    >
      <RotateCcw :size="12" />恢复默认风景
    </button>
    <p v-if="error" role="alert" class="error-text">{{ error }}</p>
    <p class="field-hint">
      自定义照片只在圈内展示，邀请页不会公开这张封面。常见图片会自动压缩；原文件最多 32
      MB，动画保留首帧。HEIC / HEIF 请先转换为 JPG / PNG。
    </p>
  </section>
</template>
