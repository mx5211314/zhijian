<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ArrowDown, ArrowUp, X } from '@lucide/vue'
import BaseModal from './BaseModal.vue'
import { useSaveState } from '../composables/use-save-state'
import SaveFeedback from './SaveFeedback.vue'
import { errorMessage } from '../lib/api'
import { randomUuid } from '../lib/crypto'
import {
  footprintsApi,
  type Footprint,
  type FootprintRoute,
  type FootprintRouteInput,
} from '../lib/footprints'
const props = defineProps<{
  open: boolean
  circleId: number
  items: Footprint[]
  item?: FootprintRoute
}>()
const emit = defineEmits<{ close: []; saved: [route: FootprintRoute] }>()
const title = ref(''),
  description = ref(''),
  ids = ref<number[]>([]),
  search = ref(''),
  busy = ref(false),
  error = ref('')
const selected = computed(() =>
  ids.value.map((id) => props.items.find((p) => p.id === id)).filter((p): p is Footprint => !!p),
)
const available = computed(() =>
  props.items.filter(
    (p) => !ids.value.includes(p.id) && `${p.title} ${p.label}`.includes(search.value.trim()),
  ),
)
let previous = '',
  requestKey = ''
watch(
  () => props.open,
  (open) => {
    if (!open) return
    title.value = props.item?.title ?? ''
    description.value = props.item?.description ?? ''
    ids.value = props.item?.stops.map((s) => s.id) ?? []
    search.value = ''
    error.value = ''
    previous = ''
    requestKey = ''
  },
  { immediate: true },
)
function move(index: number, offset: number) {
  const next = index + offset
  if (next < 0 || next >= ids.value.length) return
  const all = [...ids.value]
  ;[all[index], all[next]] = [all[next]!, all[index]!]
  ids.value = all
}
async function save() {
  if (busy.value) return
  if (!title.value.trim() || ids.value.length < 2) {
    error.value = '请填写路线名称，并选择至少两次足迹'
    return
  }
  const content: FootprintRouteInput = {
    title: title.value.trim(),
    description: description.value.trim(),
    footprintIds: [...ids.value],
  }
  const serialized = JSON.stringify(content)
  if (previous !== serialized) {
    previous = serialized
    requestKey = randomUuid()
  }
  const circleId = props.circleId
  if (!saveState.start()) return
  busy.value = true
  error.value = ''
  try {
    const result = props.item
      ? await footprintsApi.editRoute(circleId, props.item.id, content, props.item.revision)
      : await footprintsApi.createRoute(circleId, content, requestKey)
    if (props.open && circleId === props.circleId) { saveState.succeed(); emit('saved', result) }
  } catch (cause) {
    if (props.open && circleId === props.circleId) { saveState.fail(cause); error.value = errorMessage(cause) }
  } finally {
    busy.value = false
  }
}
const saveState = useSaveState({ snapshot: () => JSON.stringify([title.value, description.value, ids.value]),
  active: () => props.open, identity: () => props.circleId + ':' + props.item?.id, busy, retry: save })
async function close() { if (await saveState.confirmClose()) emit('close') }
</script>
<template>
  <BaseModal
    mobile-full-screen
    :open="open"
    :title="item ? '编辑旅行路线' : '整理一次旅行'"
    :busy="busy"
    @close="close"
  >
    <form :aria-busy="busy" class="footprint-editor" @submit.prevent="save">
      <fieldset class="footprint-fields" :disabled="busy">
        <label
          >路线名称<input
            v-model="title"
            maxlength="100"
            required
            placeholder="例如：沿着江南慢慢走"
        /></label>
        <label
          >路线说明 <span class="footprint-optional">选填</span
          ><textarea
            v-model="description"
            rows="2"
            maxlength="2000"
            placeholder="那次出发，想记住什么？"
          />
        </label>
        <div class="footprint-route-heading">
          <strong>途经顺序</strong><span>{{ ids.length }} / 50 站</span>
        </div>
        <p class="footprint-field-hint">用上下箭头整理先后顺序。地图按这个顺序连线。</p>
        <ol class="footprint-route-editor-list">
          <li v-for="(stop, index) in selected" :key="stop.id">
            <span class="footprint-stop-number">{{ index + 1 }}</span>
            <div>
              <strong>{{ stop.label }}</strong
              ><span>{{ stop.title }}</span>
            </div>
            <button
              type="button"
              class="icon-button"
              :disabled="index === 0"
              :aria-label="'上移第 ' + (index + 1) + ' 站'"
              @click="move(index, -1)"
            >
              <ArrowUp :size="16" /></button
            ><button
              type="button"
              class="icon-button"
              :disabled="index === selected.length - 1"
              :aria-label="'下移第 ' + (index + 1) + ' 站'"
              @click="move(index, 1)"
            >
              <ArrowDown :size="16" /></button
            ><button
              type="button"
              class="icon-button"
              :aria-label="'移除第 ' + (index + 1) + ' 站'"
              @click="ids = ids.filter((id) => id !== stop.id)"
            >
              <X :size="16" />
            </button>
          </li>
        </ol>
        <p v-if="!selected.length" class="footprint-field-hint">从下面挑选这次旅行留下的足迹。</p>
        <label
          >查找可添加的足迹<input v-model="search" type="search" placeholder="搜索地点或故事标题"
        /></label>
        <div class="footprint-route-available">
          <button
            v-for="stop in available"
            :key="stop.id"
            type="button"
            :disabled="ids.length >= 50"
            @click="ids.push(stop.id)"
          >
            <span
              ><strong>{{ stop.label }}</strong
              ><span>{{ stop.title }}</span></span
            ><span>添加</span>
          </button>
          <p v-if="!available.length" class="footprint-field-hint">没有更多匹配的足迹了</p>
        </div>
      </fieldset>
      <SaveFeedback :state="saveState" />
      <p v-if="error" class="error-text" role="alert">{{ error }}</p>
      <div class="modal-footer">
        <span class="footprint-field-hint">按回忆的顺序出发</span
        ><button type="submit" class="button button-primary" :disabled="busy || ids.length < 2">
          {{ saveState.label('保存路线') }}
        </button>
      </div>
    </form>
  </BaseModal>
</template>
