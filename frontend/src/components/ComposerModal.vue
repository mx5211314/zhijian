<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
  CalendarDays,
  FilePenLine,
  ImagePlus,
  Link2,
  LoaderCircle,
  LockKeyhole,
  MapPin,
  PenLine,
  Plus,
  Save,
  Send,
  Users,
  X,
} from '@lucide/vue'
import BaseModal from './BaseModal.vue'
import { useSpaceStore } from '../stores/space'
import { api, errorMessage } from '../lib/api'
import { IMAGE_ACCEPT } from '../lib/image-upload'
import type { CreatePost, Draft, Media, PostKind } from '../types'

const space = useSpaceStore()
const kind = ref<PostKind>('NOTE'),
  scope = ref('self'),
  title = ref(''),
  body = ref(''),
  location = ref(''),
  linkUrl = ref(''),
  occurredOn = ref(''),
  timeLabel = ref('')
const images = ref<Media[]>([]),
  error = ref(''),
  busy = ref(false),
  autosaving = ref(false),
  uploading = ref(false),
  showExtras = ref(false),
  draft = ref<Draft>(),
  baseline = ref('')
const fileInput = ref<HTMLInputElement>()
let autosaveTimer: ReturnType<typeof setTimeout> | undefined
const editing = computed(() => space.composerMode === 'edit')
const pending = computed(() => busy.value || autosaving.value || uploading.value)
const scopeLabel = computed(() =>
  scope.value === 'self' ? '只有你能看到' : '仅所选圈子的成员可见',
)
const modalTitle = computed(() =>
  editing.value ? '编辑这件小事' : space.composerMode === 'draft' ? '继续写草稿' : '记一件小事',
)
const availableCircles = computed(() =>
  space.circles.filter((circle) => circle.status === 'ACTIVE' || String(circle.id) === scope.value),
)
const missingCircle = computed(
  () =>
    scope.value !== 'self' && !space.circles.some((circle) => String(circle.id) === scope.value),
)
function payload(): CreatePost {
  return {
    kind: kind.value,
    visibility: scope.value === 'self' ? 'SELF' : 'CIRCLE',
    circleId: scope.value === 'self' ? undefined : Number(scope.value),
    title: title.value,
    body: body.value,
    occurredOn: occurredOn.value || undefined,
    timeLabel: timeLabel.value,
    location: location.value,
    linkUrl: linkUrl.value,
    mediaIds: images.value.map((image) => image.id),
  }
}
watch(
  () => space.composer,
  (open) => {
    clearTimeout(autosaveTimer)
    if (!open) return
    const source = space.composerSource
    draft.value = space.composerMode === 'draft' ? (source as Draft) : undefined
    kind.value = source?.kind ?? space.composerKind
    scope.value = source
      ? source.visibility === 'SELF'
        ? 'self'
        : String(source.circleId)
      : String(
          space.composerCircle ??
            space.circles.find((circle) => circle.status === 'ACTIVE')?.id ??
            'self',
        )
    title.value = source?.title ?? ''
    body.value = source?.body ?? ''
    location.value = source?.location ?? ''
    linkUrl.value = source?.linkUrl ?? ''
    occurredOn.value = source?.occurredOn ?? ''
    timeLabel.value = source?.timeLabel ?? ''
    images.value = [...(source?.images ?? [])]
    error.value = ''
    showExtras.value = !!(location.value || linkUrl.value || occurredOn.value || timeLabel.value)
    baseline.value = JSON.stringify(payload())
  },
)
// 文本和附件均参与防抖；打开已有草稿本身不会产生新修订。
const snapshot = computed(() => JSON.stringify(payload()))
const hasContent = computed(() =>
  Boolean(
    body.value ||
    title.value ||
    location.value ||
    linkUrl.value ||
    occurredOn.value ||
    timeLabel.value ||
    images.value.length,
  ),
)
function scheduleAutosave() {
  clearTimeout(autosaveTimer)
  if (
    !space.composer ||
    editing.value ||
    pending.value ||
    snapshot.value === baseline.value ||
    (!draft.value && !hasContent.value)
  )
    return
  autosaveTimer = setTimeout(() => void autosaveSilently(), 1200)
}
watch([snapshot, uploading], scheduleAutosave)
onBeforeUnmount(() => clearTimeout(autosaveTimer))
async function upload(event: Event) {
  const input = event.target as HTMLInputElement,
    files = Array.from(input.files ?? [])
  input.value = ''
  if (pending.value || !files.length) return
  if (files.length + images.value.length > 6) {
    error.value = '每条记录最多 6 张图片'
    return
  }
  uploading.value = true
  error.value = ''
  const failures: string[] = []
  try {
    for (const file of files) {
      try {
        images.value.push(await api.upload(file))
      } catch (cause) {
        failures.push(errorMessage(cause))
      }
    }
    error.value = failures.join('\n')
  } finally {
    uploading.value = false
  }
}
/** 保存到后端草稿，既不发动态，也不让圈内成员看到未完成的文字。 */
async function persistDraft(): Promise<Draft> {
  const content = payload()
  const sent = JSON.stringify(content)
  if (draft.value && sent === baseline.value) return draft.value
  const data = { ...content, revision: draft.value?.revision ?? 0 }
  const saved = draft.value
    ? await api.saveDraft(draft.value.id, data)
    : await api.createDraft(data)
  draft.value = saved
  baseline.value = sent
  return saved
}
async function autosaveSilently() {
  if (!space.composer || editing.value || pending.value || snapshot.value === baseline.value) return
  const sent = snapshot.value
  autosaving.value = true
  try {
    await persistDraft()
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    autosaving.value = false
    if (snapshot.value !== sent) scheduleAutosave()
  }
}
async function saveDraft() {
  if (pending.value) return
  clearTimeout(autosaveTimer)
  busy.value = true
  error.value = ''
  try {
    await persistDraft()
    space.composer = false
    await space.changed()
    space.message('草稿已保存，可以从“我的草稿”继续写。')
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
async function publish() {
  if (pending.value) return
  if (!body.value.trim()) {
    error.value = '先写一点想留下来的内容吧。'
    return
  }
  if (kind.value === 'MEMORY' && !title.value.trim()) {
    error.value = '给这段共同回忆起个名字吧。'
    return
  }
  clearTimeout(autosaveTimer)
  busy.value = true
  error.value = ''
  try {
    if (editing.value && space.composerSource) {
      const {
        kind: ignoredKind,
        visibility: ignoredVisibility,
        circleId: ignoredCircle,
        ...content
      } = payload()
      await api.editPost(space.composerSource.id, {
        ...content,
        revision: space.composerSource.revision,
      })
    } else if (draft.value) {
      const saved = await persistDraft()
      await api.publishDraft(saved.id, saved.revision)
    } else await api.createPost(payload())
    space.composer = false
    await space.changed()
    space.message(
      editing.value
        ? '修改已保存，朋友的补充和原来的隐私范围都保留。'
        : '记下来了。又多了一件值得回看的小事。',
    )
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
async function close() {
  if (pending.value) return
  if (editing.value) {
    if (snapshot.value !== baseline.value && !confirm('修改还没保存，确定放弃本次修改吗？')) return
    space.composer = false
    return
  }
  if (snapshot.value !== baseline.value && (hasContent.value || draft.value)) {
    clearTimeout(autosaveTimer)
    busy.value = true
    try {
      await persistDraft()
      await space.changed()
      space.message('已自动保存为仅自己可见的草稿。')
    } catch (e) {
      error.value = errorMessage(e)
      if (!confirm('草稿未能保存。要关闭并放弃本次修改吗？')) return
    } finally {
      busy.value = false
    }
  }
  space.composer = false
}
</script>
<template>
  <BaseModal :open="space.composer" :title="modalTitle" :busy="pending" @close="close">
    <form @submit.prevent="publish" class="space-y-5">
      <fieldset :disabled="busy" class="contents">
        <p v-if="editing" class="field-hint flex items-start gap-2">
          <LockKeyhole
            :size="14"
            class="shrink-0 mt-0.5"
          />编辑保留原圈子、可见范围和发布时间。已生成的公开链接会撤回，需要重新预览分享。
        </p>
        <div class="type-picker">
          <button
            type="button"
            :disabled="editing"
            :class="{ selected: kind === 'NOTE' }"
            :aria-pressed="kind === 'NOTE'"
            @click="kind = 'NOTE'"
          >
            <PenLine :size="15" />日常分享</button
          ><button
            type="button"
            :disabled="editing"
            :class="{ selected: kind === 'MEMORY' }"
            :aria-pressed="kind === 'MEMORY'"
            @click="kind = 'MEMORY'"
          >
            <Users :size="15" />共同记录
          </button>
        </div>
        <label class="field"
          ><span class="field-label">留在哪里</span
          ><select v-model="scope" class="input" :disabled="editing">
            <option v-if="missingCircle" :value="scope" disabled>原圈子已不可用，请重新选择</option>
            <option
              v-for="circle in availableCircles"
              :key="circle.id"
              :value="String(circle.id)"
              :disabled="circle.status === 'ARCHIVED'"
            >
              {{ circle.name }}{{ circle.status === 'ARCHIVED' ? '（已归档）' : '' }}
            </option>
            <option value="self">我的私密空间 · 仅自己</option>
          </select></label
        >
        <label class="field"
          ><span class="field-label">{{
            kind === 'MEMORY' ? '给这件事起个名字' : '标题（可以不写）'
          }}</span
          ><input
            v-model="title"
            class="input"
            maxlength="100"
            :required="kind === 'MEMORY'"
            placeholder="比如：一个说走就走的周末"
        /></label>
        <label class="field"
          ><span class="field-label">{{
            kind === 'MEMORY' ? '从你的视角开始，朋友可以接着补充' : '今天有什么想留住的？'
          }}</span
          ><textarea
            v-model="body"
            class="input !min-h-32"
            maxlength="10000"
            required
            placeholder="不用很精彩，一点点日常也很好。"
          />
        </label>
        <div v-if="images.length" class="image-previews">
          <div v-for="image in images" :key="image.id">
            <img :src="image.url" alt="待发布照片" /><button
              type="button"
              class="image-remove"
              aria-label="移除照片"
              :disabled="pending"
              @click="images = images.filter((item) => item.id !== image.id)"
            >
              <X :size="13" />
            </button>
          </div>
        </div>
        <div class="flex justify-between items-center gap-2 flex-wrap">
          <input
            ref="fileInput"
            type="file"
            class="hidden"
            :accept="IMAGE_ACCEPT"
            multiple
            @change="upload"
          /><button
            type="button"
            class="button button-small"
            :disabled="pending || images.length >= 6"
            @click="fileInput?.click()"
          >
            <LoaderCircle v-if="uploading" :size="14" class="spinner" /><ImagePlus
              v-else
              :size="14"
            />{{ uploading ? '上传中…' : '添几张照片'
            }}<span class="text-[#68785b]">{{ images.length }}/6</span></button
          ><button type="button" class="text-link" @click="showExtras = !showExtras">
            <Plus :size="12" />日期、地点与链接
          </button>
        </div>
        <p class="field-hint" role="status" aria-live="polite">
          {{
            uploading
              ? '正在处理并上传照片，请稍候…'
              : '常见图片会自动压缩，原文件最多 32 MB；动画保留首帧，HEIC 请先转为 JPG / PNG。'
          }}
        </p>
        <div v-if="showExtras" class="space-y-3 bg-[#f4f6ed] rounded-xl p-4">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label class="field"
              ><span class="field-label flex items-center gap-1"
                ><CalendarDays :size="12" />事情发生的日期</span
              ><input type="date" class="input" v-model="occurredOn" /></label
            ><label class="field"
              ><span class="field-label">或模糊的时间</span
              ><input v-model="timeLabel" class="input" placeholder="某个夏天" maxlength="50"
            /></label>
          </div>
          <label class="field"
            ><span class="field-label flex items-center gap-1"
              ><MapPin :size="12" />地点（自愿填写）</span
            ><input
              v-model="location"
              class="input"
              maxlength="80"
              placeholder="不需要精确地址" /></label
          ><label class="field"
            ><span class="field-label flex items-center gap-1"
              ><Link2 :size="12" />一起看过的链接</span
            ><input
              v-model="linkUrl"
              class="input"
              type="url"
              maxlength="2000"
              placeholder="https://…"
          /></label>
        </div>
        <p v-if="error" class="error-text" role="alert">{{ error }}</p>
        <div class="modal-footer flex-wrap">
          <span class="field-hint flex items-center gap-1.5"
            ><LockKeyhole :size="12" />{{ scopeLabel }}</span
          >
          <span v-if="!editing && (autosaving || draft)" class="field-hint" aria-live="polite">{{
            autosaving ? '正在保存草稿…' : snapshot === baseline ? '草稿已保存' : '草稿有未保存修改'
          }}</span>
          <div class="flex gap-2 flex-wrap">
            <button
              v-if="!editing"
              type="button"
              class="button"
              :disabled="pending || (!draft && !hasContent)"
              @click="saveDraft"
            >
              <FilePenLine :size="14" />保存草稿</button
            ><button type="submit" class="button button-primary" :disabled="pending">
              <LoaderCircle v-if="busy" :size="14" class="spinner" /><Save
                v-else-if="editing"
                :size="14"
              /><Send v-else :size="14" />{{
                busy ? '正在保存…' : editing ? '保存修改' : '发布记录'
              }}
            </button>
          </div>
        </div>
      </fieldset>
    </form>
  </BaseModal>
</template>
