<script setup lang="ts">
import { ref, watch } from 'vue'
import { LoaderCircle, LockKeyhole, Users } from '@lucide/vue'
import { useRouter } from 'vue-router'
import BaseModal from './BaseModal.vue'
import { useSpaceStore } from '../stores/space'
import { api, errorMessage } from '../lib/api'
import CircleAppearancePicker from './CircleAppearancePicker.vue'
import type { CircleAppearance } from '../types'
const space = useSpaceStore(),
  router = useRouter()
const name = ref(''),
  description = ref(''),
  coverKey = ref('mountain'),
  error = ref(''),
  busy = ref(false)
const uploading = ref(false)
const appearance = ref<CircleAppearance>({ position: 50, theme: 'forest' })
watch(
  () => space.createCircleOpen,
  (open) => {
    if (open) {
      name.value = ''
      description.value = ''
      coverKey.value = 'mountain'
      appearance.value = { position: 50, theme: 'forest' }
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
      name: name.value,
      description: description.value,
      coverKey: coverKey.value,
      appearance: appearance.value,
    })
    space.createCircleOpen = false
    await space.changed()
    await router.push('/circles/' + circle.id)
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
    @close="space.createCircleOpen = false"
    ><form :aria-busy="busy || uploading" class="space-y-5" @submit.prevent="create">
      <p class="text-[12px] text-[#656e59]">不用分类，不用标签。名字可以是你们之间的一个暗号。</p>
      <label class="field"
        ><span class="field-label">圈子名字</span
        ><input
          v-model="name"
          class="input"
          maxlength="40"
          required
          placeholder="比如：周末出逃计划" /></label
      ><label class="field"
        ><span class="field-label">这里会装下什么故事？</span
        ><textarea
          v-model="description"
          class="input !min-h-20"
          maxlength="300"
          placeholder="一句介绍，或者只有你们懂的话。"
        />
      </label>
      <CircleAppearancePicker
        v-model="appearance"
        v-model:cover-key="coverKey"
        :name="name"
        :disabled="busy"
        @busy="uploading = $event"
      />
      <div class="flex gap-3 rounded-xl bg-[#f0f4e9] p-4">
        <LockKeyhole :size="18" class="text-[#646f53] shrink-0 mt-1" />
        <div>
          <p class="text-[12px] text-[#59714a]">这是一个私密圈子</p>
          <p class="text-[11px] text-[#686f5c] mt-1">
            只有你邀请的人能加入。圈内的故事不会被搜索或公开推荐。
          </p>
        </div>
      </div>
      <p v-if="error" class="error-text" role="alert">{{ error }}</p>
      <div class="modal-footer !justify-end">
        <button type="submit" class="button button-primary" :disabled="busy || uploading">
          <LoaderCircle v-if="busy" :size="14" class="spinner" /><Users v-else :size="15" />{{
            busy ? '正在创建…' : '创建圈子'
          }}
        </button>
      </div>
    </form></BaseModal
  >
</template>
