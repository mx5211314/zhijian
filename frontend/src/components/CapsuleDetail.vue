<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { CalendarDays, Check, Hourglass, LoaderCircle, LockKeyhole, RefreshCw } from '@lucide/vue'
import {
  capsules,
  capsuleAccessLost,
  capsuleDateTime,
  capsuleDays,
  capsuleModes,
  type Capsule,
} from '../lib/capsules'
import { errorMessage } from '../lib/api'
import { fullDate } from '../lib/format'
import type { Media } from '../types'
import BaseModal from './BaseModal.vue'
import Avatar from './Avatar.vue'
import ResponsiveImage from './ResponsiveImage.vue'
import CapsuleEditor from './CapsuleEditor.vue'
import '../styles/capsules.css'
const props = defineProps<{ id: number }>()
const emit = defineEmits<{ close: []; update: [capsule: Capsule]; unavailable: [id: number] }>()
const item = ref<Capsule>(),
  loading = ref(false),
  error = ref(''),
  editor = ref(false),
  photo = ref<Media>(),
  imageError = ref(false)
let serial = 0,
  controller: AbortController | undefined
async function load() {
  controller?.abort()
  controller = new AbortController()
  const request = ++serial
  loading.value = true
  error.value = ''
  try {
    const result = await capsules.detail(props.id, controller.signal)
    if (request === serial) {
      item.value = result
      emit('update', result)
    }
  } catch (cause) {
    if (request === serial && !controller.signal.aborted) {
      error.value = errorMessage(cause)
      item.value = undefined
      photo.value = undefined
      editor.value = false
      if (capsuleAccessLost(cause)) emit('unavailable', props.id)
    }
  } finally {
    if (request === serial) loading.value = false
  }
}
watch(
  () => props.id,
  () => {
    item.value = undefined
    photo.value = undefined
    editor.value = false
    void load()
  },
  { immediate: true },
)
const timer = setInterval(() => {
  if (!document.hidden && !editor.value && !loading.value) void load()
}, 30000)
function visible() {
  if (!document.hidden && !editor.value) void load()
}
document.addEventListener('visibilitychange', visible)
onBeforeUnmount(() => {
  serial++
  controller?.abort()
  clearInterval(timer)
  document.removeEventListener('visibilitychange', visible)
  item.value = undefined
  photo.value = undefined
})
function saved(value: Capsule) {
  editor.value = false
  item.value = value
  emit('update', value)
}
function closeEditor() {
  editor.value = false
  void load()
}
</script>
<template>
  <BaseModal
    open
    :title="item?.opened ? '来自过去的心意' : '等待未来的那一天'"
    wide
    @close="emit('close')"
  >
    <p :aria-busy="loading" v-if="loading && !item" class="loading" role="status">
      <LoaderCircle :size="18" class="spinner" />正在取回胶囊…
    </p>
    <p v-if="error" class="error-text" role="alert">
      {{ error }} <button type="button" class="text-link" @click="load">重新加载</button>
    </p>
    <article v-if="item" class="capsule-detail">
      <div class="capsule-detail-heading">
        <span class="capsule-kind"
          >{{ capsuleModes[item.mode]
          }}<span v-if="item.circleName"> · {{ item.circleName }}</span></span
        >
        <h2>{{ item.title }}</h2>
        <p><CalendarDays :size="14" />{{ fullDate(item.opensOn) }} 开启 · 北京时间</p>
        <small>{{ item.creator.displayName }} 创建于 {{ capsuleDateTime(item.createdAt) }}</small>
      </div>
      <div v-if="!item.opened" class="capsule-sealed-panel">
        <div class="capsule-seal-icon"><LockKeyhole :size="30" :stroke-width="1.3" /></div>
        <h3>心意已封好，时间会替你保管</h3>
        <p>
          还有 <strong>{{ capsuleDays(item.opensOn) }}</strong> 天，就能打开这份胶囊。
        </p>
        <small>正文和照片在约定日期前都无法查看。</small>
      </div>
      <section class="capsule-participants" aria-label="胶囊参与者">
        <div class="capsule-subheading">
          <h3>一起等待的人</h3>
          <span>{{ item.sealedCount }} 份已封存</span>
        </div>
        <div class="capsule-participant-list">
          <div v-for="person in item.participants" :key="person.user.id">
            <Avatar :user="person.user" :size="32" /><span
              ><strong>{{ person.user.displayName }}</strong
              ><small>{{
                !person.active
                  ? '已离开圈子'
                  : person.sealed
                    ? '已封存'
                    : person.canWrite
                      ? item.opened
                        ? '未放入内容'
                        : '等待放入心意'
                      : '等待收取'
              }}</small></span
            ><Check v-if="person.sealed" :size="14" /><Hourglass v-else :size="14" />
          </div>
        </div>
      </section>
      <div v-if="item.canContribute" class="capsule-contribute">
        <p>这里还留着你的位置。放入你自己的那一份，和大家一起等未来。</p>
        <button class="button button-primary" type="button" @click="editor = true">
          <LockKeyhole :size="15" />放入我的那一份
        </button>
      </div>
      <p v-else-if="!item.opened && item.mySealed" class="capsule-own-sealed">
        <Check :size="15" />你放入的内容已封存，约定那天再见。
      </p>
      <section v-if="item.opened" aria-label="当初封存的内容" class="capsule-opened-entries">
        <div class="capsule-subheading">
          <h3>那时的我们，留下了这些</h3>
          <span>{{ fullDate(item.opensOn) }} 如约开启</span>
        </div>
        <article v-for="entry in item.entries" :key="entry.id" class="capsule-letter">
          <header>
            <Avatar :user="entry.author" :size="36" />
            <div>
              <strong>{{ entry.author.displayName }}</strong
              ><small>封存于 {{ capsuleDateTime(entry.sealedAt) }}</small>
            </div>
            <LockKeyhole :size="16" />
          </header>
          <p v-if="entry.body" class="capsule-letter-body">{{ entry.body }}</p>
          <div v-if="entry.images.length" class="capsule-photos">
            <button
              v-for="(image, index) in entry.images"
              :key="image.id"
              type="button"
              :aria-label="`查看 ${entry.author.displayName} 的照片 ${index + 1}`"
              @click="
                photo = image;
                imageError = false
              "
            >
              <ResponsiveImage
                :src="image.url"
                :alt="`${entry.author.displayName} 封存的照片 ${index + 1}`"
                original
                fallback="quiet"
                loading="lazy"
              />
            </button>
          </div>
        </article>
        <p v-if="!item.entries.length" class="field-hint">这份胶囊中暂时没有你可查看的内容。</p>
      </section>
      <button type="button" class="text-link capsule-refresh" :disabled="loading" @click="load">
        <RefreshCw :size="13" />刷新胶囊
      </button>
    </article>
    <CapsuleEditor v-if="editor && item" :capsule="item" @close="closeEditor" @saved="saved" />
    <BaseModal
      v-if="photo && item?.opened"
      open
      title="胶囊里的照片"
      wide
      @close="photo = undefined"
      ><p v-if="imageError" role="alert" class="error-text">照片暂时无法读取，请关闭后刷新胶囊。</p>
      <ResponsiveImage
        v-else
        :src="photo.url"
        alt="当初封存的照片大图"
        class="capsule-photo-full"
        original
        fallback="photo"
        priority
        @error="imageError = true"
    /></BaseModal>
  </BaseModal>
</template>
