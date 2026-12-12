<script setup lang="ts">
import { ref, watch } from 'vue'
import { socialApi, parseSocialTags, type DiscoverStatus } from '../lib/social-api'
import { errorMessage } from '../lib/api'
const props = defineProps<{ postId: number; revision: number; active: boolean }>()
const state = ref<DiscoverStatus>()
const tags = ref(''),
  confirmed = ref(false),
  busy = ref(false),
  error = ref('')
let serial = 0
const retryKey = ref(0)
watch(
  () => [props.postId, props.revision, props.active, retryKey.value],
  async () => {
    const current = ++serial
    state.value = undefined
    confirmed.value = false
    error.value = ''
    if (!props.active) return
    try {
      const result = await socialApi.discoveryStatus(props.postId)
      if (current === serial) {
        state.value = result
        tags.value = result.tags.join('，')
      }
    } catch (cause) {
      if (current === serial) error.value = errorMessage(cause)
    }
  },
  { immediate: true },
)
watch(tags, () => {
  confirmed.value = false
})
async function save(withdraw = false) {
  if (busy.value || (!withdraw && !confirmed.value)) return
  busy.value = true
  error.value = ''
  const current = serial
  try {
    if (withdraw) await socialApi.withdraw(props.postId)
    const next = withdraw
      ? { active: false, tags: [] }
      : await socialApi.enroll(props.postId, props.revision, parseSocialTags(tags.value))
    if (current === serial) {
      state.value = next
      confirmed.value = false
    }
  } catch (cause) {
    if (current === serial) error.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section
    v-if="active"
    class="rounded-xl border border-[var(--theme-line)] p-4 my-5"
    aria-label="公开发现授权"
  >
    <h3 class="font-medium text-sm text-[var(--theme-ink)]">让更多人发现这篇日常</h3>
    <p class="field-hint mt-2 leading-6">
      加入后，公开版本、昵称与标签可被搜索和推荐，读者可以关注你、发送消息申请。只生成分享链接时不会自动加入。
    </p>
    <p v-if="state?.active" class="text-sm text-[var(--theme-ink)] my-3" role="status">已加入公开发现</p>
    <label class="field mt-3"
      ><span class="field-label">兴趣标签（可选，最多 5 项）</span
      ><input
        v-model="tags"
        class="input"
        placeholder="例如：摄影，散步，读书"
        maxlength="124"
        :disabled="busy || !state"
    /></label>
    <label class="flex gap-2 items-start text-sm leading-6 mt-4"
      ><input
        v-model="confirmed"
        type="checkbox"
        class="mt-1.5"
        :disabled="busy || !state"
      />我已检查公开预览，确认加入公开搜索与推荐</label
    >
    <p v-if="error" class="error-text mt-3" role="alert">{{ error }}</p>
    <button v-if="error && !state" type="button" class="button mt-3" :disabled="busy" @click="retryKey++">重试加载发现授权</button>
    <div class="flex flex-wrap gap-3 mt-4">
      <button
        type="button"
        class="button button-small button-primary"
        :disabled="busy || !confirmed || !state"
        @click="save()"
      >
        {{ state?.active ? '更新发现授权' : '加入公开发现' }}
      </button>
      <button
        v-if="state?.active"
        type="button"
        class="button button-small"
        :disabled="busy"
        @click="save(true)"
      >
        退出公开发现
      </button>
    </div>
  </section>
</template>
