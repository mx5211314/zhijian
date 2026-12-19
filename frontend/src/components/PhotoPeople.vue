<script setup lang="ts">
import AppSelect from './AppSelect.vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Check, Eye, EyeOff, LoaderCircle, Pencil, Trash2, UserPlus, Users, X } from '@lucide/vue'
import { errorMessage } from '../lib/api'
import {
  containedPhoto,
  photoPeople,
  photoPoint,
  peopleAccessLost,
  type PhotoPeopleDetail,
} from '../lib/photo-people'
import type { StoryPhoto } from '../types'

const props = defineProps<{ photo: StoryPhoto; source?: string }>()
const emit = defineEmits<{ ready: []; unavailable: []; busy: [value: boolean]; changed: [] }>()
const image = ref<HTMLImageElement>()
const stage = ref<HTMLElement>()
const nameInput = ref<HTMLInputElement | HTMLSelectElement>()
const ready = ref(false),
  loading = ref(true),
  busy = ref(false),
  error = ref('')
const detail = ref<PhotoPeopleDetail>()
const visible = ref(true),
  detailsOpen = ref(false),
  selectedTagId = ref<number>(),
  placing = ref(false),
  point = ref<{ x: number; y: number }>()
const mode = ref<'member' | 'name'>('member'),
  memberId = ref(''),
  name = ref('')
const editingStory = ref(false),
  storyDraft = ref(''),
  storyRevision = ref(0)
const frame = ref({ left: 0, top: 0, width: 0, height: 0 })
const controller = new AbortController()
let observer: ResizeObserver | undefined
let mounted = true
const placement = computed(() => ({
  left: frame.value.left + 'px',
  top: frame.value.top + 'px',
  width: frame.value.width + 'px',
  height: frame.value.height + 'px',
}))
const hasDetails = computed(
  () => !!detail.value && (detail.value.tags.length > 0 || !!detail.value.story.trim()),
)
const showDetails = computed(() => hasDetails.value || detailsOpen.value)
try {
  visible.value = localStorage.getItem('between:photo-people-visible') !== 'false'
} catch {
  /* 浏览器禁止存储时仍可使用开关。 */
}
watch(visible, (value) => {
  if (!value) cancelTag()
  try {
    localStorage.setItem('between:photo-people-visible', String(value))
  } catch {
    /* 显示偏好无需持久化也可工作。 */
  }
})
watch(busy, (value) => emit('busy', value), { flush: 'sync' })

function resize() {
  if (!image.value || !stage.value || !ready.value) return
  const box = image.value.getBoundingClientRect(),
    parent = stage.value.getBoundingClientRect()
  const fit = containedPhoto(
    {
      left: box.left - parent.left,
      top: box.top - parent.top,
      width: box.width,
      height: box.height,
    },
    image.value.naturalWidth,
    image.value.naturalHeight,
  )
  frame.value = fit
}
async function loaded() {
  ready.value = true
  await nextTick()
  resize()
  emit('ready')
}
function failed() {
  ready.value = false
  detail.value = undefined
  emit('unavailable')
}
async function load() {
  loading.value = true
  error.value = ''
  detail.value = undefined
  detailsOpen.value = false
  selectedTagId.value = undefined
  try {
    const result = await photoPeople.get(props.photo.id, controller.signal)
    if (mounted) {
      detail.value = result
      detailsOpen.value = result.tags.length > 0 || !!result.story.trim()
      selectedTagId.value = undefined
      if (editingStory.value) storyRevision.value = result.revision
    }
  } catch (cause) {
    if (mounted) handleError(cause)
  } finally {
    if (mounted) loading.value = false
  }
}
function handleError(cause: unknown) {
  error.value = errorMessage(cause)
  if (peopleAccessLost(cause)) {
    detail.value = undefined
    failed()
  }
}
async function mutate(action: () => Promise<PhotoPeopleDetail>): Promise<boolean> {
  if (busy.value) return false
  busy.value = true
  error.value = ''
  try {
    const result = await action()
    if (!mounted) return false
    detail.value = result
    emit('changed')
    return true
  } catch (cause) {
    if (mounted) handleError(cause)
    return false
  } finally {
    if (mounted) busy.value = false
  }
}
function cancelTag() {
  placing.value = false
  point.value = undefined
  memberId.value = ''
  name.value = ''
}
function beginTag() {
  detailsOpen.value = true
  visible.value = true
  placing.value = true
  point.value = undefined
  error.value = ''
}
async function selectPosition(event: MouseEvent) {
  if (!placing.value || !ready.value || busy.value || !stage.value) return
  const box = stage.value.getBoundingClientRect()
  point.value = photoPoint(event.clientX - box.left, event.clientY - box.top, frame.value)
  if (point.value) {
    await nextTick()
    nameInput.value?.focus()
  }
}
async function add() {
  if (!point.value || !detail.value?.canAdd) return
  if (mode.value === 'member' ? !memberId.value : !name.value.trim()) {
    error.value = '请选择圈友或填写称呼。'
    return
  }
  if (
    await mutate(() =>
      photoPeople.add(
        props.photo.id,
        {
          ...point.value!,
          ...(mode.value === 'member'
            ? { userId: Number(memberId.value) }
            : { name: name.value.trim() }),
        },
        controller.signal,
      ),
    )
  )
    cancelTag()
}
function editStory() {
  detailsOpen.value = true
  storyDraft.value = detail.value?.story ?? ''
  storyRevision.value = detail.value?.revision ?? 0
  editingStory.value = true
}
async function saveStory() {
  if (
    await mutate(() =>
      photoPeople.story(
        props.photo.id,
        { story: storyDraft.value, revision: storyRevision.value },
        controller.signal,
      ),
    )
  )
    editingStory.value = false
}
function stopArrow(event: KeyboardEvent) {
  if (['ArrowLeft', 'ArrowRight'].includes(event.key)) event.stopPropagation()
}
onMounted(() => {
  observer = new ResizeObserver(resize)
  if (stage.value) observer.observe(stage.value)
  void load()
})
onBeforeUnmount(() => {
  mounted = false
  controller.abort()
  observer?.disconnect()
  emit('busy', false)
})
</script>

<template>
  <section class="photo-people" aria-label="照片人物与合照说明" @keydown="stopArrow">
    <div
      ref="stage"
      class="photo-viewer-stage people-photo-stage"
      :aria-busy="!ready"
      :class="{ 'is-placing': placing }"
    >
      <div v-if="!ready" class="photo-viewer-feedback" role="status" aria-label="正在打开照片">
        <LoaderCircle :size="20" class="spinner" aria-hidden="true" />正在打开照片…
      </div>
      <img
        ref="image"
        :src="source || photo.url"
        :aria-hidden="!ready || undefined"
        loading="eager"
        fetchpriority="high"
        decoding="async"
        :alt="photo.caption?.trim() || photo.uploader.displayName + '上传的照片'"
        :class="{ 'opacity-0': !ready }"
        @load="loaded"
        @error="failed"
      />
      <div v-if="ready" class="people-photo-layer" :style="placement">
        <button
          v-if="placing"
          type="button"
          class="people-position-target"
          aria-label="在照片上选择人物位置"
          @click="selectPosition"
          @keydown.enter.prevent="point = { x: 5000, y: 5000 }"
          @keydown.space.prevent="point = { x: 5000, y: 5000 }"
        ></button>
        <template v-if="visible">
          <button
            v-for="(tag, index) in detail?.tags"
            :key="tag.id"
            class="people-marker"
            :class="{ pending: tag.state === 'PENDING', selected: selectedTagId === tag.id }"
            type="button"
            :style="{ left: tag.x / 100 + '%', top: tag.y / 100 + '%' }"
            :aria-label="tag.name + (tag.state === 'PENDING' ? '，待本人确认' : '')"
            :aria-pressed="selectedTagId === tag.id"
            :title="tag.name"
            @click.stop="selectedTagId = selectedTagId === tag.id ? undefined : tag.id"
          >
            {{ index + 1
            }}<span v-if="selectedTagId === tag.id" class="people-marker-name">{{ tag.name }}</span>
          </button>
          <span
            v-if="point"
            class="people-marker people-marker-new"
            :style="{ left: point.x / 100 + '%', top: point.y / 100 + '%' }"
            aria-label="新标记位置"
            >＋</span
          >
        </template>
      </div>
    </div>
    <button
      v-if="ready && detail && !showDetails && (detail.canAdd || detail.canEditStory)"
      type="button"
      class="photo-people-reveal"
      @click="detailsOpen = true"
    >
      <Users :size="16" />标记人物或添加说明
    </button>
    <div v-if="ready && showDetails" class="people-toolbar">
      <button
        class="button"
        type="button"
        :aria-pressed="visible"
        :disabled="busy"
        @click="visible = !visible"
      >
        <Eye v-if="visible" :size="16" /><EyeOff v-else :size="16" />{{
          visible ? '隐藏人物标记' : '显示人物标记'
        }}
      </button>
      <button
        v-if="detail?.canAdd && !placing"
        class="button"
        type="button"
        :disabled="busy"
        @click="beginTag"
      >
        <UserPlus :size="16" />标记人物
      </button>
      <span :aria-busy="loading" v-if="loading" role="status" class="field-hint"
        >正在读取人物…</span
      >
    </div>
    <div v-if="placing" class="people-editor">
      <p class="field-hint">
        {{
          point
            ? '位置已选好，也可以重新点选。'
            : '点击照片里的人物位置；键盘操作可按 Enter 选中心，再调节位置。'
        }}
      </p>
      <form :aria-busy="busy" v-if="point" @submit.prevent="add">
        <div class="people-position-fields">
          <label class="field"
            ><span class="field-label">水平位置</span
            ><input
              v-model.number="point.x"
              class="input"
              type="range"
              min="0"
              max="10000"
              step="10"
              aria-label="人物水平位置"
              :disabled="busy"
          /></label>
          <label class="field"
            ><span class="field-label">垂直位置</span
            ><input
              v-model.number="point.y"
              class="input"
              type="range"
              min="0"
              max="10000"
              step="10"
              aria-label="人物垂直位置"
              :disabled="busy"
          /></label>
        </div>
        <div class="people-editor-fields">
          <label class="field"
            ><span class="field-label">标记方式</span
            ><AppSelect v-model="mode" class="input" aria-label="人物标记方式" :disabled="busy">
              <option value="member">关联圈友</option>
              <option value="name">填写称呼</option>
            </AppSelect></label
          >
          <label v-if="mode === 'member'" class="field"
            ><span class="field-label">这位圈友是</span
            ><AppSelect
              ref="nameInput"
              v-model="memberId"
              class="input"
              aria-label="选择被标记的圈友"
              :disabled="busy"
              required
            >
              <option value="">请选择圈友</option>
              <option
                v-for="person in detail?.members"
                :key="person.userId!"
                :value="String(person.userId)"
              >
                {{ person.name }}
              </option>
            </AppSelect></label
          >
          <label v-else class="field"
            ><span class="field-label">当时的称呼</span
            ><input
              ref="nameInput"
              v-model="name"
              class="input"
              maxlength="60"
              aria-label="人物称呼"
              placeholder="例如：小姨、隔壁班的阿明"
              :disabled="busy"
              required
          /></label>
        </div>
        <p class="field-hint">关联其他圈友后，标记会等待本人确认。</p>
        <div class="people-actions">
          <button class="button button-primary" type="submit" :disabled="busy">
            <Check :size="15" />保存人物标记</button
          ><button class="button" type="button" :disabled="busy" @click="cancelTag">
            取消标记
          </button>
        </div>
      </form>
      <button v-else class="text-link mt-2" type="button" @click="cancelTag">
        <X :size="14" />取消标记
      </button>
    </div>
    <div v-if="showDetails && visible && detail && ready" class="people-list-section">
      <h3 class="people-section-title">
        <Users :size="16" />照片里有谁<span class="field-hint">{{ detail.tags.length }} 位</span>
      </h3>
      <ul v-if="detail.tags.length" class="people-list" aria-label="照片人物清单">
        <li v-for="(tag, index) in detail.tags" :key="tag.id">
          <span class="people-list-number">{{ index + 1 }}</span>
          <div class="people-list-name">
            <span>{{ tag.name }}</span
            ><span class="field-hint">{{
              tag.state === 'PENDING'
                ? '待本人确认'
                : tag.state === 'CONFIRMED'
                  ? '本人已确认'
                  : '自填称呼'
            }}</span>
          </div>
          <div class="people-actions">
            <button
              v-if="tag.canConfirm"
              class="button"
              type="button"
              :disabled="busy"
              :aria-label="'确认我是' + tag.name"
              @click="mutate(() => photoPeople.confirm(photo.id, tag.id, controller.signal))"
            >
              <Check :size="15" />这是我</button
            ><button
              v-if="tag.canRemove"
              class="button"
              type="button"
              :disabled="busy"
              :aria-label="'移除' + tag.name + '的人物标记'"
              @click="mutate(() => photoPeople.remove(photo.id, tag.id, controller.signal))"
            >
              <Trash2 :size="15" />移除
            </button>
          </div>
        </li>
      </ul>
      <p v-else class="field-hint">还没有人物标记，给多年后的自己留个提示吧。</p>
    </div>
    <div v-if="showDetails && detail && ready" class="people-group-story">
      <div class="people-section-heading">
        <h3 class="people-section-title">合照说明</h3>
        <button
          v-if="detail.canEditStory && !editingStory"
          class="text-link"
          type="button"
          :disabled="busy"
          @click="editStory"
        >
          <Pencil :size="14" />{{ detail.story ? '编辑合照说明' : '写合照说明' }}
        </button>
      </div>
      <form :aria-busy="busy" v-if="editingStory" @submit.prevent="saveStory">
        <label class="field"
          ><span class="field-label">关系、站位和那天的小故事</span
          ><textarea
            v-model="storyDraft"
            class="input"
            rows="4"
            maxlength="2000"
            aria-label="合照说明"
            placeholder="从左到右是谁？那天发生了什么有趣的小事？"
            :disabled="busy"
          ></textarea>
        </label>
        <div class="people-actions mt-2">
          <button class="button button-primary" type="submit" :disabled="busy">保存合照说明</button
          ><button class="button" type="button" :disabled="busy" @click="editingStory = false">
            取消编辑
          </button>
        </div>
      </form>
      <p v-else class="post-text wrap-anywhere" :class="{ 'field-hint': !detail.story }">
        {{ detail.story || '记下当时大家的关系、站位，或照片背后的小故事。' }}
      </p>
    </div>
    <p v-if="error" class="error-text" role="alert">{{ error }}</p>
    <button v-if="error && !busy" class="button mt-2" type="button" @click="load">
      重新载入人物与说明
    </button>
  </section>
</template>

<style scoped>
.people-photo-stage {
  position: relative;
}
.people-photo-layer {
  position: absolute;
  pointer-events: none;
}
.people-position-target {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  min-height: 0 !important;
  border: 2px dashed #e9e4bc;
  background: color-mix(in srgb, var(--theme-surface) 3%, transparent);
  cursor: crosshair;
  pointer-events: auto;
  border-radius: 4px;
}
.people-position-target:focus-visible {
  outline: 3px solid #e3c976;
  outline-offset: -5px;
}
.people-marker {
  position: absolute;
  transform: translate(-50%, -50%);
  display: grid;
  place-items: center;
  width: 27px;
  height: 27px;
  border: 2px solid white;
  border-radius: 50%;
  background: var(--theme-accent);
  color: var(--theme-on-accent);
  font-size: 12px;
  font-weight: 600;
  box-shadow: 0 2px 6px #0006;
  min-height: 0 !important;
  padding: 0;
  cursor: pointer;
  pointer-events: auto;
  z-index: 1;
}
.people-marker:focus-visible {
  outline: 3px solid #e3c976;
  outline-offset: 3px;
}
.people-marker.selected {
  z-index: 2;
}
.people-marker.pending {
  background: #785719;
  color: #ffffff;
  border-style: dashed;
}
.people-marker-new {
  background: #a23e28;
  color: #ffffff;
}
.people-marker-name {
  position: absolute;
  left: 50%;
  bottom: 31px;
  transform: translateX(-50%);
  max-width: 110px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  background: color-mix(in srgb, var(--theme-accent) 91%, transparent);
  color: var(--theme-on-accent);
  padding: 3px 7px;
  border-radius: 5px;
  font-weight: 400;
  pointer-events: none;
}
.photo-people-reveal {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 40px;
  margin-top: 12px;
  padding: 7px 11px;
  border: 1px solid var(--theme-line);
  border-radius: 8px;
  color: var(--theme-ink);
  background: var(--theme-surface-soft);
  font-size: 12px;
}
.photo-people-reveal:hover {
  background: var(--theme-surface-soft);
}
.people-toolbar,
.people-actions,
.people-section-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.people-toolbar {
  margin-top: 12px;
}
.people-editor {
  background: var(--theme-surface-soft);
  padding: 14px;
  border: 1px solid var(--theme-line);
  border-radius: 10px;
  margin-top: 12px;
}
.people-position-fields,
.people-editor-fields {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  margin: 10px 0;
  min-width: 0;
}
.people-editor-fields .field,
.people-position-fields .field {
  min-width: 0;
}
.people-list-section,
.people-group-story {
  margin-top: 18px;
}
.people-section-title {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 14px;
  font-weight: 600;
  color: var(--theme-ink);
  margin: 0 0 9px;
}
.people-section-heading {
  justify-content: space-between;
  margin-bottom: 8px;
}
.people-section-heading h3 {
  margin: 0;
}
.people-list {
  list-style: none;
  padding: 0;
  margin: 0;
}
.people-list li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 9px;
  padding: 9px 0;
  border-bottom: 1px solid var(--theme-line);
  min-width: 0;
}
.people-list-number {
  display: grid;
  place-items: center;
  flex: 0 0 24px;
  height: 24px;
  border-radius: 50%;
  background: var(--theme-surface-soft);
  color: var(--theme-ink);
  font-size: 12px;
}
.people-list-name {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 70px;
  overflow-wrap: anywhere;
  gap: 3px;
}
.people-group-story .post-text {
  font-size: 14px;
}
@media (max-width: 480px) {
  .people-editor-fields,
  .people-position-fields {
    grid-template-columns: 1fr;
    gap: 9px;
  }
  .people-editor {
    padding: 11px;
  }
  .people-marker-name {
    max-width: 75px;
  }
  .people-list .people-actions {
    margin-left: auto;
  }
}
</style>
