<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { Check, Pin, Settings2 } from '@lucide/vue'
import { api, errorMessage } from '../lib/api'
import { accessLost } from '../lib/list-loading'
import { circleOrganization, toggleCirclePin } from '../lib/circle-organization'
import { circleCoverUrl } from '../lib/circle-appearance'
import { useSpaceStore } from '../stores/space'
import BaseModal from './BaseModal.vue'
import FilterSelect from './FilterSelect.vue'
import ResponsiveImage from './ResponsiveImage.vue'
import '../styles/circle-organization.css'
import type { Circle } from '../types'

const space = useSpaceStore()
const open = ref(false), loading = ref(false), saving = ref(false), error = ref('')
const circles = ref<Circle[]>([])
const organizationGroups = computed(() => [
  { label: '置顶圈子', pinned: true, items: circles.value.filter(circle => circle.pinned) },
  { label: '其他圈子', pinned: false, items: circles.value.filter(circle => !circle.pinned) },
].filter(group => group.items.length))
const changeMessage = ref('')
let controller: AbortController | undefined
let version = 0
async function load() {
  controller?.abort()
  const active = new AbortController(); controller = active
  loading.value = true; error.value = ''
  try {
    const result = await api.circles(active.signal)
    if (!active.signal.aborted) circles.value = result.filter(c => c.status === 'ACTIVE').map(c => ({ ...c }))
  } catch (cause) {
    if (!active.signal.aborted) { error.value = errorMessage(cause); if (accessLost(cause)) circles.value = [] }
  }
  finally { if (!active.signal.aborted) loading.value = false }
}
function show() { open.value = true; circles.value = []; changeMessage.value = ''; void load() }
function close() { if (!saving.value) { open.value = false; controller?.abort() } }
function pin(circle: Circle) {
  circles.value = toggleCirclePin(circles.value, circle.id)
  changeMessage.value = circle.pinned ? '已取消置顶“' + circle.name + '”，保存后生效。' : '已将“' + circle.name + '”移到置顶圈子，保存后生效。'
}
function position(circle: Circle, value: string) {
  const siblings = circles.value.filter(item => !!item.pinned === !!circle.pinned)
  const target = Number(value)
  if (!Number.isSafeInteger(target) || target < 0 || target >= siblings.length) return
  const start = circles.value.findIndex(item => !!item.pinned === !!circle.pinned)
  const result = circles.value.filter(item => item.id !== circle.id)
  result.splice(start + target, 0, circle)
  circles.value = result
  changeMessage.value = '“' + circle.name + '”已移到本组第 ' + (target + 1) + ' 位，保存后生效。'
}
async function save() {
  if (saving.value || loading.value || error.value) return
  const request = ++version
  saving.value = true; error.value = ''
  try {
    await circleOrganization.save(circles.value)
    if (request !== version) return
    open.value = false
    await space.changed()
    if (request !== version) return
    space.message('圈子顺序和置顶已保存')
  } catch (cause) { if (request === version) error.value = errorMessage(cause) }
  finally { if (request === version) saving.value = false }
}
onBeforeUnmount(() => { version++; controller?.abort() })
</script>

<template>
  <button type="button" class="button button-small" @click="show"><Settings2 :size="14" />整理圈子</button>
  <BaseModal :open="open" title="整理我的圈子" class="circle-organization-modal" :busy="saving" @close="close">
    <p class="organization-description">把常用圈子放在前面，再选择它们在组内的位置。</p>
    <p class="organization-private-note">仅整理你自己的圈子列表，保存后同步到侧栏。</p>
    <p :aria-busy="loading" v-if="loading" role="status" class="mt-4">正在读取圈子…</p>
    <div v-else class="organization-groups">
      <section v-for="group in organizationGroups" :key="String(group.pinned)" class="organization-group" :aria-label="group.label">
        <h3><Pin v-if="group.pinned" :size="14" />{{ group.label }}<span>{{ group.items.length }}</span></h3>
        <ol class="organization-list" :aria-label="group.label + '顺序'">
          <li v-for="(circle, index) in group.items" :key="circle.id" class="organization-row" :class="{ pinned: circle.pinned }" :data-organization-circle="circle.id">
            <ResponsiveImage :src="circleCoverUrl(circle)" sizes="44px" alt="" class="organization-cover" />
            <div class="organization-name"><strong>{{ circle.name }}</strong><small>{{ circle.pinned ? '置顶显示' : '普通显示' }}</small></div>
            <div class="organization-actions">
              <button type="button" class="organization-pin" :class="{ selected: circle.pinned }" :aria-label="(circle.pinned ? '已置顶，取消置顶' : '置顶') + circle.name" :aria-pressed="!!circle.pinned" :disabled="saving" @click="pin(circle)">
                <Check v-if="circle.pinned" :size="15" /><Pin v-else :size="15" /><span>{{ circle.pinned ? '已置顶' : '置顶' }}</span>
              </button>
              <FilterSelect :model-value="String(index)" :label="circle.name + '在' + group.label + '中的位置'" :options="group.items.map((_, i) => ({ value: String(i), label: '第 ' + (i + 1) + ' 位' }))" :disabled="saving || group.items.length < 2" @update:model-value="position(circle, $event)" />
            </div>
          </li>
        </ol>
      </section>
    </div>
    <p class="organization-change" role="status" aria-live="polite">{{ changeMessage }}</p>
    <p v-if="!loading && !circles.length && !error" class="mt-4 text-[12px]">暂时没有可整理的正常圈子。</p>
    <p v-if="error" role="alert" class="error-text mt-4">{{ error }}<button type="button" class="text-link ml-2" :disabled="saving" @click="load">重新加载圈子</button></p>
    <div class="modal-footer"><button type="button" class="button" :disabled="saving" @click="close">取消</button><button type="button" class="button button-primary" :disabled="saving || loading || !!error || !circles.length" @click="save">{{ saving ? '保存中…' : '保存整理' }}</button></div>
  </BaseModal>
</template>
