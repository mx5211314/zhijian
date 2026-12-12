<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { LoaderCircle, LockKeyhole, Users } from '@lucide/vue'
import { useRouter } from 'vue-router'
import BaseModal from './BaseModal.vue'
import { useSpaceStore } from '../stores/space'
import { api, errorMessage } from '../lib/api'
import CircleAppearancePicker from './CircleAppearancePicker.vue'
import type { CircleAppearance } from '../types'
import { useConfirmationStore } from '../stores/confirmation'
import { registerUnsavedEditor } from '../lib/unsaved-changes'
const space = useSpaceStore(),
  router = useRouter()
const name = ref(''),
  description = ref(''),
  coverKey = ref('mountain'),
  error = ref(''),
  busy = ref(false)
const uploading = ref(false)
const appearance = ref<CircleAppearance>({ position: 50, theme: 'forest' })
const appearanceOpen = ref(false)
const confirmation = useConfirmationStore()
const snapshot = () =>
  JSON.stringify([name.value, description.value, coverKey.value, appearance.value])
const baseline = ref(snapshot())
const dirty = computed(() => snapshot() !== baseline.value)
const unregister = registerUnsavedEditor({
  active: () => space.createCircleOpen,
  dirty: () => dirty.value,
  busy: () => busy.value || uploading.value,
  snapshot,
})
function beforeUnload(event: BeforeUnloadEvent) {
  if (space.createCircleOpen && (dirty.value || busy.value || uploading.value)) {
    event.preventDefault()
    event.returnValue = ''
  }
}
window.addEventListener('beforeunload', beforeUnload)
onBeforeUnmount(() => {
  unregister()
  window.removeEventListener('beforeunload', beforeUnload)
})
async function close() {
  if (busy.value || uploading.value) return
  const current = snapshot()
  if (
    dirty.value &&
    !(await confirmation.ask({
      title: '先放下这个圈子？',
      message: '还没有创建，已填写的名字和外观设置会丢失。',
      confirmLabel: '放弃创建',
      cancelLabel: '继续填写',
    }))
  )
    return
  if (!busy.value && !uploading.value && snapshot() === current) space.createCircleOpen = false
}
watch(
  () => space.createCircleOpen,
  (open) => {
    if (open) {
      name.value = ''
      description.value = ''
      coverKey.value = 'mountain'
      appearance.value = { position: 50, theme: 'forest' }
      appearanceOpen.value = false
      baseline.value = snapshot()
      error.value = ''
    }
  },
)
async function create() {
  if (uploading.value || busy.value) return
  if (!name.value.trim()) {
    error.value = '先给你们的圈子起个名字。'
    return
  }
  busy.value = true
  try {
    const circle = await api.createCircle({
      name: name.value.trim(),
      description: description.value.trim(),
      coverKey: coverKey.value,
      appearance: appearance.value,
    })
    space.createCircleOpen = false
    await Promise.allSettled([space.changed(), router.push('/circles/' + circle.id)])
    space.message('小圈子建好了，邀请朋友一起加入吧。')
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <BaseModal
    :open="space.createCircleOpen"
    title="建一个属于你们的圈子"
    :busy="busy || uploading"
    class="create-circle-modal"
    @close="close"
    ><form :aria-busy="busy || uploading" class="create-circle-form" @submit.prevent="create">
      <div class="create-circle-body">
        <p class="field-hint">先起个名字，就有了属于你们的地方。</p>
        <label class="field"
          ><span class="field-label">圈子名字</span
          ><input
            v-model="name"
            class="input"
            maxlength="40"
            required
            :disabled="busy || uploading"
            placeholder="比如：周末出逃计划" /></label
        ><label class="field"
          ><span class="field-label">一句介绍 <small>选填</small></span
          ><textarea
            v-model="description"
            class="input !min-h-20"
            maxlength="300"
            :disabled="busy || uploading"
            placeholder="一句介绍，或者只有你们懂的话。"
          />
        </label>
        <details
          class="create-circle-appearance"
          :open="appearanceOpen"
          @toggle="appearanceOpen = ($event.target as HTMLDetailsElement).open"
        >
          <summary @click="(busy || uploading) && $event.preventDefault()">
            调整封面与主题 <small>也可以创建后再改</small>
          </summary>
          <CircleAppearancePicker
            v-model="appearance"
            v-model:cover-key="coverKey"
            :name="name"
            :disabled="busy || uploading"
            @busy="uploading = $event"
          />
        </details>
        <div class="create-circle-privacy">
          <LockKeyhole :size="18" class="text-[var(--theme-ink)] shrink-0 mt-1" />
          <div>
            <p>私密圈子 · 仅圈友可见</p>
            <p class="field-hint">加入需要邀请，故事不会公开推荐。</p>
          </div>
        </div>
      </div>
      <div class="create-circle-footer">
        <p v-if="error" class="error-text" role="alert">{{ error }}</p>
        <div class="create-circle-actions">
          <button type="button" class="button" :disabled="busy || uploading" @click="close">
            取消
          </button>
          <button type="submit" class="button button-primary" :disabled="busy || uploading">
            <LoaderCircle v-if="busy" :size="14" class="spinner" /><Users v-else :size="15" />{{
              busy ? '正在创建…' : '创建圈子'
            }}
          </button>
        </div>
      </div>
    </form></BaseModal
  >
</template>
