<script setup lang="ts">
import PageHeader from '../components/PageHeader.vue'
import AppSelect from '../components/AppSelect.vue'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { useRouter } from 'vue-router'
import { ArrowLeft, LoaderCircle, Plus, UsersRound } from '@lucide/vue'
import { api, errorMessage } from '../lib/api'
import type { Circle, Draft, DraftCollaboration, Member } from '../types'
const items = ref<DraftCollaboration[]>([])
const drafts = ref<Draft[]>([])
const circles = ref<Circle[]>([])
const members = ref<Member[]>([])
const currentUserId = ref<number>()
const membersLoading = ref(false)
const membersError = ref('')
let memberRequest = 0, loadRequest = 0, alive = true
const draftId = ref<number>()
const invited = ref<number[]>([])
const busy = ref(false)
const loading = ref(true)
const error = ref('')
const notice = ref('')
const router = useRouter()
async function load() {
  const current = ++loadRequest
  loading.value = true
  error.value = ''
  try {
    const [collaborations, allDrafts, allCircles, me] = await Promise.all([
      api.draftCollaborations(),
      api.drafts(),
      api.circles(),
      api.me(),
    ])
    if (!alive || current !== loadRequest) return
    items.value = collaborations
    circles.value = allCircles
    currentUserId.value = me.id
    const existing = new Set(collaborations.map((item) => item.draftId))
    const activeCircles = new Set(
      allCircles.filter((circle) => circle.status === 'ACTIVE').map((circle) => circle.id),
    )
    drafts.value = allDrafts.filter(
      (d) =>
        d.kind === 'MEMORY' &&
        d.visibility === 'CIRCLE' &&
        d.circleId &&
        activeCircles.has(d.circleId) &&
        !existing.has(d.id),
    )
    if (draftId.value && !drafts.value.some(item => item.id === draftId.value)) {
      memberRequest++; draftId.value = undefined; members.value = []; invited.value = []; membersError.value = ''; membersLoading.value = false
    }
  } catch (e) {
    if (alive && current === loadRequest) error.value = errorMessage(e)
  } finally {
    if (alive && current === loadRequest) loading.value = false
  }
}
async function chooseDraft() {
  const serial = ++memberRequest
  membersError.value = ''
  members.value = []
  invited.value = []
  notice.value = ''
  const draft = drafts.value.find((d) => d.id === draftId.value)
  if (!draft?.circleId) {
    membersLoading.value = false
    return
  }
  membersLoading.value = true
  try {
    const result = await api.members(draft.circleId)
    if (alive && serial === memberRequest)
      members.value = result.filter((member) => member.user.id !== currentUserId.value)
  } catch (e) {
    if (alive && serial === memberRequest) membersError.value = errorMessage(e)
  } finally {
    if (alive && serial === memberRequest) membersLoading.value = false
  }
}
async function create() {
  const draft = drafts.value.find((d) => d.id === draftId.value)
  if (
    !draft ||
    invited.value.length === 0 ||
    invited.value.length > 20 ||
    busy.value ||
    membersLoading.value
  )
    return
  busy.value = true
  error.value = ''
  try {
    const result = await api.createDraftCollaboration(draft.id, invited.value)
    if (!alive) return
    notice.value = '协作空间已创建，受邀圈友现在可以参与。'
    draftId.value = undefined
    invited.value = []
    await router.push('/draft-collaborations/' + result.id)
  } catch (e) {
    if (alive) error.value = errorMessage(e)
  } finally {
    if (alive) busy.value = false
  }
}
onMounted(load)
onBeforeUnmount(() => { alive = false; memberRequest++; loadRequest++ })
function circleName(id: number) {
  return circles.value.find((c) => c.id === id)?.name ?? '已归档圈子'
}
</script>
<template>
  <section class="gallery-collaborations-page">
  <RouterLink to="/drafts" class="text-link mb-5"><ArrowLeft :size="13" />回到草稿</RouterLink>
  <PageHeader eyebrow="共同创作" title="邀请圈友一起写" description="选一份草稿，邀请熟悉的人补上各自的视角。作者审阅后发布，未发布内容只对参与者可见。" />
  <p v-if="error" role="alert" class="error-text mb-4">{{ error }}</p>
  <button v-if="error" type="button" class="button mb-4" :disabled="loading || busy || membersLoading" @click="load">重试加载协作与草稿</button>
  <p v-if="notice" role="status" class="field-hint mb-4">{{ notice }}</p>
  <section class="paper-panel p-5 mb-6">
    <h2 class="text-[16px] text-[var(--theme-ink)] font-medium flex items-center gap-2">
      <Plus :size="17" />选择草稿与圈友
    </h2>
    <p class="field-hint mt-2">仅支持已保存为“圈内可见”的共同回忆草稿。</p>
    <label class="field-label block mt-4" for="collaboration-draft">选择共同回忆草稿</label>
    <AppSelect
      id="collaboration-draft"
      v-model="draftId"
      class="input mt-2 w-full"
      :disabled="busy || loading"
      @change="chooseDraft"
    >
      <option :value="undefined">选择草稿</option>
      <option v-for="draft in drafts" :key="draft.id" :value="draft.id">
        {{ draft.title || '未命名回忆' }} · {{ circleName(draft.circleId!) }}
      </option>
    </AppSelect>
    <div v-if="draftId" class="mt-4">
      <p class="field-label">邀请同圈成员（1 至 20 位）</p>
      <p :aria-busy="membersLoading" v-if="membersLoading" role="status" class="field-hint mt-2">正在加载圈友…</p>
      <div v-else-if="membersError" class="mt-2"><p class="error-text" role="alert">{{ membersError }}</p><button type="button" class="button mt-2" :disabled="busy || loading" @click="chooseDraft">重试加载圈友</button></div>
      <p v-else-if="!members.length" class="field-hint mt-2">当前没有可邀请的其他圈友。</p>
      <label v-for="member in members" :key="member.user.id" class="flex items-center gap-3 py-2">
        <input
          v-model="invited"
          type="checkbox"
          :value="member.user.id"
          :disabled="busy || (!invited.includes(member.user.id) && invited.length >= 20)"
        />
        <span>{{ member.user.displayName }}</span
        ><span class="field-hint">{{
          member.role === 'OWNER' ? '圈主' : member.role === 'ADMIN' ? '管理员' : '成员'
        }}</span>
      </label>
      <button
        class="button button-primary mt-3"
        :disabled="busy || membersLoading || !invited.length"
        @click="create"
      >
        <LoaderCircle v-if="busy" :size="14" class="spinner" />创建协作空间
      </button>
    </div>
  </section>
  <h2 class="text-[18px] text-[var(--theme-ink)] font-medium mb-3">我参与的协作</h2>
  <div :aria-busy="loading" role="status" v-if="loading" class="loading">
    <LoaderCircle :size="18" class="spinner" />正在加载协作草稿…
  </div>
  <div v-else-if="items.length" class="grid gap-3">
    <RouterLink
      v-for="item in items"
      :key="item.id"
      :to="'/draft-collaborations/' + item.id"
      class="paper-panel p-4 flex items-center gap-3 hover:shadow-sm"
    >
      <UsersRound :size="19" class="text-[var(--theme-ink)] shrink-0" />
      <div class="min-w-0 flex-1">
        <h3 class="font-medium truncate">{{ item.draftTitle || '未命名共同回忆' }}</h3>
        <p class="field-hint">
          {{ item.circleName }} · {{ item.collaborators.length }} 位参与者 ·
          {{ item.sections.length }} 个分段
        </p>
      </div>
      <span class="field-hint">打开 →</span>
    </RouterLink>
  </div>
  <p v-else class="field-hint">还没有参与中的协作。创建后，受邀圈友也会在这里看到。</p>
  </section>
</template>
