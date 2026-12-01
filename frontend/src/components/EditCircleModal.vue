<script setup lang="ts">
import { ref, watch } from 'vue'
import { LoaderCircle, Save } from '@lucide/vue'
import BaseModal from './BaseModal.vue'
import { useSpaceStore } from '../stores/space'
import { api, errorMessage } from '../lib/api'
import CircleAppearancePicker from './CircleAppearancePicker.vue'
import { useSaveState } from '../composables/use-save-state'
import SaveFeedback from './SaveFeedback.vue'
import type { Circle, CircleAppearance } from '../types'
const props = defineProps<{ circle: Circle; open: boolean }>(),
  emit = defineEmits<{ close: [] }>(),
  space = useSpaceStore()
const name = ref(''),
  description = ref(''),
  coverKey = ref(''),
  error = ref(''),
  busy = ref(false)
const uploading = ref(false)
const appearance = ref<CircleAppearance>({ position: 50, theme: 'forest' })
watch(
  [() => props.circle, () => props.open],
  ([circle, open]) => {
    if (!open) return
    name.value = circle.name
    description.value = circle.description
    coverKey.value = circle.coverKey
    appearance.value = {
      mediaId: circle.coverMediaId,
      position: circle.coverPosition ?? 50,
      theme: circle.theme ?? 'forest',
    }
    error.value = ''
  },
  { immediate: true },
)
async function save() {
  if (uploading.value || busy.value) return
  if (!name.value.trim()) {
    error.value = '圈子名称不能为空'
    return
  }
  if (!saveState.start()) return
  busy.value = true
  error.value = ''
  try {
    await api.updateCircle(props.circle.id, {
      name: name.value,
      description: description.value,
      coverKey: coverKey.value,
      appearance: appearance.value,
    })
    saveState.succeed()
    emit('close')
    await space.changed()
    space.message('圈子资料已更新')
  } catch (e) {
    saveState.fail(e)
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
const saveState = useSaveState({
  snapshot: () => JSON.stringify([name.value, description.value, coverKey.value, appearance.value]),
  active: () => props.open, identity: () => props.circle.id,
  busy: () => busy.value || uploading.value, retry: save,
})
async function close() { if (await saveState.confirmClose()) emit('close') }
</script>
<template>
  <BaseModal :open="open" title="编辑圈子资料" :busy="busy || uploading" @close="close"
    ><form :aria-busy="busy || uploading" class="space-y-5" @submit.prevent="save">
      <label class="field"
        ><span class="field-label">圈子名称</span
        ><input class="input" v-model="name" maxlength="40" required /></label
      ><label class="field"
        ><span class="field-label">圈子介绍</span
        ><textarea class="input !min-h-24" v-model="description" maxlength="300" />
      </label>
      <CircleAppearancePicker
        v-model="appearance"
        v-model:cover-key="coverKey"
        :name="name"
        :disabled="busy"
        @busy="uploading = $event"
      />
      <SaveFeedback :state="saveState" />
      <p v-if="error" class="error-text" role="alert">{{ error }}</p>
      <div class="modal-footer !justify-end">
        <button class="button button-primary" type="submit" :disabled="busy || uploading">
          <LoaderCircle v-if="busy" :size="14" class="spinner" /><Save v-else :size="14" />{{ saveState.label('保存修改') }}
        </button>
      </div>
    </form></BaseModal
  >
</template>
