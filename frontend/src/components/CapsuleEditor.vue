<script setup lang="ts">
import AppSelect from './AppSelect.vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ImagePlus, LoaderCircle, LockKeyhole, X } from '@lucide/vue'
import { useSpaceStore } from '../stores/space'
import { api, errorMessage } from '../lib/api'
import { IMAGE_ACCEPT } from '../lib/image-upload'
import { randomUuid } from '../lib/crypto'
import {
  capsules,
  capsuleModes,
  capsuleTomorrow,
  capsuleToday,
  capsuleMaxDate,
  capsuleAccessLost,
  capsuleUncertain,
  type Capsule,
  type CapsuleInput,
  type CapsuleSeal,
  type CapsuleMode,
} from '../lib/capsules'
import type { Media, User } from '../types'
import BaseModal from './BaseModal.vue'
import DatePicker from './DatePicker.vue'
import Avatar from './Avatar.vue'
import ResponsiveImage from './ResponsiveImage.vue'
import '../styles/capsules.css'

const props = defineProps<{ circleId?: number; capsule?: Capsule }>()
const emit = defineEmits<{ close: []; saved: [capsule: Capsule] }>()
const space = useSpaceStore()
const mode = ref<CapsuleMode>(props.circleId ? 'GROUP' : 'SELF'),
  circle = ref(props.circleId),
  title = ref(''),
  opensOn = ref(capsuleTomorrow()),
  body = ref(''),
  images = ref<Media[]>([]),
  selected = ref<number[]>([])
const people = ref<User[]>([]),
  peopleLoading = ref(false),
  peopleError = ref(''),
  error = ref(''),
  busy = ref(false),
  uploading = ref(false),
  confirmed = ref(false)
const minDate = capsuleTomorrow(),
  maxDate = capsuleMaxDate()
const activeCircles = computed(() => space.circles.filter((c) => c.status === 'ACTIVE'))
const pending = ref<CapsuleInput | CapsuleSeal>()
const locked = computed(() => busy.value || uploading.value || !!pending.value)
let key = randomUuid(),
  serial = 0,
  alive = true,
  controller: AbortController | undefined
watch(
  [mode, circle, selected, title, opensOn, body, images],
  () => {
    key = randomUuid()
  },
  { deep: true, flush: 'sync' },
)
async function loadPeople() {
  controller?.abort()
  controller = new AbortController()
  const request = ++serial
  people.value = []
  peopleError.value = ''
  selected.value = []
  peopleLoading.value = false
  if (mode.value === 'SELF' || !circle.value || props.capsule) return
  peopleLoading.value = true
  try {
    const result = await capsules.recipients(circle.value, controller.signal)
    if (alive && request === serial) people.value = result
  } catch (cause) {
    if (alive && request === serial && !controller.signal.aborted)
      peopleError.value = errorMessage(cause)
  } finally {
    if (alive && request === serial) peopleLoading.value = false
  }
}
watch([mode, circle], () => void loadPeople(), { immediate: true })
onBeforeUnmount(() => {
  alive = false
  serial++
  controller?.abort()
  body.value = ''
  images.value = []
})
async function upload(event: Event) {
  const input = event.target as HTMLInputElement,
    files = [...(input.files ?? [])]
  input.value = ''
  if (!files.length || locked.value) return
  error.value = ''
  if (images.value.length + files.length > 6) {
    error.value = '每份胶囊最多放 6 张照片'
    return
  }
  uploading.value = true
  try {
    for (const file of files) {
      const image = await api.upload(file)
      if (!alive) return
      images.value.push(image)
    }
  } catch (cause) {
    if (alive) error.value = errorMessage(cause)
  } finally {
    if (alive) uploading.value = false
  }
}
async function submit() {
  if (busy.value || uploading.value) return
  error.value = ''
  if (!pending.value) {
    if (!props.capsule && (!title.value.trim() || title.value.length > 80)) {
      error.value = '请写一个 80 字以内的胶囊标题'
      return
    }
    if (!props.capsule && (opensOn.value <= capsuleToday() || opensOn.value > capsuleMaxDate())) {
      error.value = '开启日期必须晚于今天，且在未来十年内'
      return
    }
    if (
      !props.capsule &&
      mode.value !== 'SELF' &&
      (!circle.value ||
        !selected.value.length ||
        selected.value.length > 20 ||
        selected.value.some((id) => !people.value.some((p) => p.id === id)))
    ) {
      error.value = '请选择圈子和 1 至 20 位当前圈友'
      return
    }
    if (!body.value.trim() && !images.value.length) {
      error.value = '请写一段文字或放入至少一张照片'
      return
    }
    if (body.value.length > 10000) {
      error.value = '文字最多 10000 字'
      return
    }
    if (!confirmed.value) {
      error.value = '请先确认封存后无法修改和提前查看'
      return
    }
    const content = {
      body: body.value.trim(),
      mediaIds: images.value.map((i) => i.id),
      requestKey: key,
    }
    pending.value = props.capsule
      ? content
      : {
          ...content,
          mode: mode.value,
          circleId: mode.value === 'SELF' ? null : circle.value,
          recipientIds: mode.value === 'SELF' ? [] : [...selected.value],
          title: title.value.trim(),
          opensOn: opensOn.value,
        }
  }
  busy.value = true
  try {
    const result = props.capsule
      ? await capsules.seal(props.capsule.id, pending.value!)
      : await capsules.create(pending.value as CapsuleInput)
    if (alive) {
      pending.value = undefined
      body.value = ''
      images.value = []
      emit('saved', result)
    }
  } catch (cause) {
    if (alive) {
      if (!capsuleUncertain(cause)) pending.value = undefined
      error.value = pending.value
        ? '还没能确认封存结果。请重试确认，会沿用同一次封存。'
        : errorMessage(cause)
      if (capsuleAccessLost(cause)) {
        people.value = []
        selected.value = []
      }
    }
  } finally {
    if (alive) busy.value = false
  }
}
</script>

<template>
  <BaseModal
    open
    :title="capsule ? '放入我的那一份' : '写给未来的某一天'"
    :busy="busy || uploading"
    @close="emit('close')"
  >
    <form :aria-busy="busy || uploading" class="capsule-editor" @submit.prevent="submit">
      <div class="capsule-editor-intro">
        <LockKeyhole :size="20" />
        <p>
          {{
            capsule
              ? `「${capsule.title}」将在 ${capsule.opensOn} 开启。`
              : '把今天的话和照片，交给未来慢慢打开。'
          }}<small>封存后，包括你自己，都要等到约定的日期。</small>
        </p>
      </div>
      <fieldset v-if="!capsule" :disabled="locked" class="capsule-fields">
        <legend class="sr-only">胶囊安排</legend>
        <div class="capsule-mode-options" role="group" aria-label="胶囊方式">
          <button
            v-for="(label, value) in capsuleModes"
            :key="value"
            type="button"
            :aria-pressed="mode === value"
            :class="{ selected: mode === value }"
            @click="mode = value"
          >
            {{ label }}
          </button>
        </div>
        <p class="field-hint">
          {{
            mode === 'SELF'
              ? '留一封只有未来的自己能读到的信。'
              : mode === 'FRIENDS'
                ? '你来写，约定那一天与你选中的圈友一起阅读。'
                : '每个人各自放入一份，到期再一起发现彼此的心意。'
          }}
        </p>
        <label class="capsule-field"
          ><span>胶囊标题 <small>参与者现在就能看到</small></span
          ><input
            v-model="title"
            class="input"
            maxlength="80"
            placeholder="比如：一年后，看看我们走到了哪里"
            required
        /></label>
        <template v-if="mode !== 'SELF'">
          <label class="capsule-field"
            ><span>选择圈子</span
            ><AppSelect v-model="circle" class="input" required
              ><option :value="undefined" disabled>选择一个圈子</option>
              <option v-for="c in activeCircles" :key="c.id" :value="c.id">
                {{ c.name }}
              </option></AppSelect
            ></label
          >
          <fieldset class="capsule-recipient-fieldset">
            <legend>
              选择{{ mode === 'GROUP' ? '共同封存的圈友' : '收件人' }} <small>最多 20 人</small>
            </legend>
            <p :aria-busy="peopleLoading" v-if="peopleLoading" class="field-hint" role="status">
              正在查看当前圈友…
            </p>
            <p v-if="peopleError" class="error-text" role="alert">
              {{ peopleError }}
              <button class="text-link" type="button" @click="loadPeople">重试</button>
            </p>
            <p v-if="circle && !peopleLoading && !peopleError && !people.length" class="field-hint">
              这个圈子暂时没有可选圈友。
            </p>
            <div class="capsule-people">
              <label
                v-for="person in people"
                :key="person.id"
                :class="{ selected: selected.includes(person.id) }"
                ><input
                  v-model="selected"
                  type="checkbox"
                  :value="person.id"
                  :aria-label="person.displayName"
                  :disabled="selected.length >= 20 && !selected.includes(person.id)"
                /><Avatar :user="person" :size="28" /><span>{{ person.displayName }}</span></label
              >
            </div>
          </fieldset>
        </template>
        <div class="capsule-field">
          <span>开启日期</span
          ><DatePicker
            v-model="opensOn"
            label="选择胶囊开启日期"
            :min="minDate"
            :max="maxDate"
            :disabled="locked"
          /><small class="field-hint">北京时间，当天 00:00 起可以打开。</small>
        </div>
      </fieldset>
      <label class="capsule-field"
        ><span>想对未来说的话</span
        ><textarea
          v-model="body"
          class="input capsule-letter-input"
          rows="7"
          maxlength="10000"
          :disabled="locked"
          placeholder="此刻的你，在期待什么？又想留下些什么？"
        /><small class="field-hint">{{ body.length }} / 10000</small></label
      >
      <div class="capsule-upload-heading">
        <span>放几张今天的照片</span
        ><label class="button button-small" :class="{ 'opacity-50': locked || images.length >= 6 }"
          ><LoaderCircle v-if="uploading" class="spinner" :size="14" /><ImagePlus
            v-else
            :size="14" />{{ uploading ? '正在上传…' : '添加照片'
          }}<input
            type="file"
            class="sr-only"
            aria-label="添加胶囊照片"
            :accept="IMAGE_ACCEPT"
            multiple
            :disabled="locked || images.length >= 6"
            @change="upload"
        /></label>
      </div>
      <div v-if="images.length" class="capsule-photo-drafts">
        <div v-for="(image, index) in images" :key="image.id">
          <ResponsiveImage
            :src="image.url"
            :alt="`待封存照片 ${index + 1}`"
            original
            fallback="quiet"
          /><button
            type="button"
            :disabled="locked"
            :aria-label="`移除照片 ${index + 1}`"
            @click="images.splice(index, 1)"
          >
            <X :size="14" />
          </button>
        </div>
      </div>
      <label class="capsule-confirm"
        ><input v-model="confirmed" type="checkbox" :disabled="locked" /><span
          >我知道封存后无法修改内容、收件人和日期，也无法提前查看。{{
            capsule || mode === 'SELF' ? '' : '收件人退圈后将失去访问资格。'
          }}</span
        ></label
      >
      <p v-if="error" class="error-text" role="alert">{{ error }}</p>
      <div class="modal-actions">
        <button type="button" class="button" :disabled="busy || uploading" @click="emit('close')">
          {{ pending ? '关闭后查看列表' : '再想想' }}</button
        ><button
          type="submit"
          class="button button-primary"
          :disabled="busy || uploading || peopleLoading"
        >
          <LoaderCircle v-if="busy" class="spinner" :size="15" /><LockKeyhole v-else :size="15" />{{
            busy ? '正在封存…' : pending ? '重试确认封存' : '确认封存'
          }}
        </button>
      </div>
    </form>
  </BaseModal>
</template>
