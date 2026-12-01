<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock3,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  UserRoundPlus,
} from '@lucide/vue'
import { useRoute } from 'vue-router'
import { api, errorMessage } from '../lib/api'
import { joinDate, joinDescription, joinStatus } from '../lib/join-request'
import { avatarText } from '../lib/avatar-label'
import { useConfirmationStore } from '../stores/confirmation'
import { useJoinRequestStore } from '../stores/join-requests'
import { useSpaceStore } from '../stores/space'
import type { Circle, JoinRequest } from '../types'
import BaseModal from '../components/BaseModal.vue'
import EmptyState from '../components/EmptyState.vue'

const route = useRoute(),
  confirmation = useConfirmationStore(),
  notices = useJoinRequestStore(),
  space = useSpaceStore()
const circleId = computed(() => (route.params.id ? Number(route.params.id) : undefined))
const managed = computed(() => circleId.value !== undefined)
const filter = ref<'PENDING' | 'HISTORY'>('PENDING')
const circle = ref<Circle>(),
  items = ref<JoinRequest[]>([]),
  cursor = ref<number | null>(null)
const loading = ref(false),
  error = ref(''),
  actionError = ref(''),
  feedback = ref(''),
  busy = ref<number | null>(null)
const retryMore = ref(false),
  rejection = ref<JoinRequest>(),
  note = ref(''),
  rejecting = ref(false)
let generation = 0
async function load(more = false) {
  const version = ++generation,
    target = circleId.value
  loading.value = true
  error.value = ''
  retryMore.value = more
  try {
    const [result, detail] = await Promise.all([
      target === undefined
        ? api.joinRequests(more ? (cursor.value ?? undefined) : undefined)
        : api.circleJoinRequests(
            target,
            filter.value,
            more ? (cursor.value ?? undefined) : undefined,
          ),
      target === undefined ? undefined : api.circle(target),
    ])
    if (version !== generation) return
    items.value = [
      ...new Map(
        (more ? [...items.value, ...result.items] : result.items).map((row) => [row.id, row]),
      ).values(),
    ]
    cursor.value = result.nextCursor
    circle.value = detail
    actionError.value = ''
    const selected = Number(route.query.request)
    if (Number.isSafeInteger(selected) && selected > 0 && !items.value.some((row) => row.id === selected)) {
      const selectedRow = target === undefined
        ? await api.joinRequest(selected)
        : await api.circleJoinRequest(target, selected)
      if (version !== generation) return
      items.value.unshift(selectedRow)
    }
    if (!more && selected > 0) {
      await nextTick()
      if (version !== generation) return
      if (typeof document !== 'undefined')
        document.getElementById('join-request-' + selected)?.scrollIntoView({ block: 'nearest' })
    }
    if (!managed.value) {
      const unread = items.value.filter((row) => row.id && !row.read && row.status !== 'PENDING')
      const marked = await Promise.allSettled(
        unread.map(async (row) => {
          await api.readJoin(row.id!)
          if (version === generation) row.read = true
        }),
      )
      if (version !== generation) return
      if (marked.some((result) => result.status === 'rejected'))
        actionError.value = '申请结果已显示，已读状态暂未保存。稍后可重新检查。'
      if (unread.length) void notices.load()
    }
  } catch (cause) {
    if (version !== generation) return
    error.value = errorMessage(cause)
    // 失去管理权限后立即移除旧申请资料，网络失败仍保留原列表供重试。
    if (typeof cause === 'object' && cause && 'response' in cause) {
      const status = (cause as { response?: { status?: number } }).response?.status
      if (status === 403 || status === 404 || status === 401) {
        items.value = []
        circle.value = undefined
        cursor.value = null
        rejection.value = undefined
      }
    }
  } finally {
    if (version === generation) loading.value = false
  }
}
watch(
  [circleId, filter, () => route.query.request],
  () => {
    generation++
    items.value = []
    circle.value = undefined
    cursor.value = null
    rejection.value = undefined
    actionError.value = feedback.value = ''
    void load()
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  generation++
})
async function decide(row: JoinRequest, decision: 'APPROVE' | 'REJECT') {
  if (busy.value || !row.id || circleId.value === undefined) return
  const target = circleId.value,
    version = generation
  if (
    decision === 'APPROVE' &&
    !(await confirmation.ask({
      title: '确认让「' + row.applicant.displayName + '」加入？',
      message: '请先确认这是你认识的朋友。通过后，对方可以查看圈内已有的记录、照片、活动和成员。',
      confirmLabel: '确认通过',
    }))
  )
    return
  if (busy.value || target !== circleId.value || version !== generation) return
  busy.value = row.id
  actionError.value = feedback.value = ''
  try {
    const result = await api.decideJoin(
      target,
      row.id,
      decision,
      decision === 'REJECT' ? note.value : '',
    )
    if (target !== circleId.value || version !== generation) return
    items.value = items.value.filter((item) => item.id !== row.id)
    rejection.value = undefined
    feedback.value =
      decision === 'APPROVE'
        ? result.applicant.displayName + ' 已加入圈子。'
        : '已拒绝这次申请，对方可以查看处理结果。'
    void notices.load()
    await load()
    await space.changed()
  } catch (cause) {
    if (target === circleId.value && version === generation) {
      actionError.value = errorMessage(cause)
      if (
        typeof cause === 'object' &&
        cause &&
        'response' in cause &&
        [401, 403, 404].includes(
          (cause as { response?: { status?: number } }).response?.status ?? 0,
        )
      ) {
        items.value = []
        circle.value = undefined
        rejection.value = undefined
      }
    }
  } finally {
    busy.value = null
  }
}
async function withdraw(row: JoinRequest) {
  if (busy.value || !row.id) return
  if (
    !(await confirmation.ask({
      title: '撤回这次入圈申请？',
      message: '撤回后旧邀请不会恢复，重新申请需要朋友发一条新邀请。',
      confirmLabel: '撤回申请',
      tone: 'danger',
    }))
  )
    return
  if (busy.value) return
  const version = generation
  busy.value = row.id
  actionError.value = feedback.value = ''
  try {
    const result = await api.withdrawJoin(row.id)
    if (version !== generation) return
    items.value = items.value.map((item) => (item.id === row.id ? result : item))
    feedback.value = '申请已撤回。'
    void notices.load()
  } catch (cause) {
    if (version === generation) actionError.value = errorMessage(cause)
  } finally {
    busy.value = null
  }
}
function reject(row: JoinRequest) {
  rejection.value = row
  note.value = ''
  actionError.value = ''
}
async function submitRejection() {
  if (!rejection.value || rejecting.value) return
  rejecting.value = true
  try {
    await decide(rejection.value, 'REJECT')
  } finally {
    rejecting.value = false
  }
}
</script>

<template>
  <RouterLink :to="managed ? '/circles/' + circleId : '/circles'" class="text-link mb-5"
    ><ArrowLeft :size="15" />{{ managed ? '回到圈子' : '回到我的圈子' }}</RouterLink
  >
  <header class="join-page-heading">
    <span class="join-heading-icon"
      ><ShieldCheck v-if="managed" :size="27" /><UserRoundPlus v-else :size="27"
    /></span>
    <div>
      <div class="section-kicker">
        {{ managed ? circle?.name || 'CIRCLE REQUESTS' : 'MY REQUESTS' }}
      </div>
      <h1 class="page-title mt-2">{{ managed ? '入圈申请' : '我的入圈申请' }}</h1>
      <p class="page-description">
        {{
          managed
            ? '先认出这位朋友，再让对方走进你们的圈子。'
            : '朋友确认后，就能一起留下新的故事。'
        }}
      </p>
    </div>
  </header>
  <div class="join-list-toolbar">
    <div v-if="managed" class="tabs" role="group" aria-label="申请分类">
      <button
        class="tab"
        :class="{ selected: filter === 'PENDING' }"
        :aria-pressed="filter === 'PENDING'"
        @click="filter = 'PENDING'"
      >
        待处理
      </button>
      <button
        class="tab"
        :class="{ selected: filter === 'HISTORY' }"
        :aria-pressed="filter === 'HISTORY'"
        @click="filter = 'HISTORY'"
      >
        已处理
      </button>
    </div>
    <p v-else class="field-hint">只有你能查看自己的申请记录。</p>
    <button class="button button-small" :disabled="loading || !!busy" @click="load()">
      <RefreshCw :size="14" />{{ loading ? '正在检查…' : '检查最新状态' }}
    </button>
  </div>
  <p v-if="circle?.status === 'ARCHIVED'" class="field-hint mb-4">
    圈子已归档，申请仅可查看，恢复圈子也不会恢复旧申请。
  </p>
  <p v-if="feedback" class="join-feedback" role="status"><Check :size="17" />{{ feedback }}</p>
  <p v-if="actionError && !rejection" class="error-text mb-4" role="alert">{{ actionError }}</p>
  <div v-if="error" class="mb-5">
    <p class="error-text" role="alert">{{ error }}</p>
    <button class="button mt-3" :disabled="loading" @click="load(retryMore)">重新加载申请</button>
  </div>
  <p :aria-busy="loading" v-if="loading && !items.length" class="loading" role="status">
    <LoaderCircle :size="18" class="spinner" />正在读取申请…
  </p>
  <section class="join-request-list" aria-label="入圈申请列表" :aria-busy="loading">
    <article
      v-for="row in items"
      :key="row.id!"
      :id="'join-request-' + row.id"
      class="paper-panel join-request-card"
      :class="{ 'join-highlight': Number(route.query.request) === row.id }"
      :aria-label="(managed ? row.applicant.displayName : row.circleName) + '的申请'"
    >
      <header>
        <div class="join-request-identity">
          <span
            class="join-text-avatar"
            :style="{ fontSize: 42 * avatarText(row.applicant.displayName).scale + 'px' }"
            :aria-label="row.applicant.displayName"
            >{{ avatarText(row.applicant.displayName).text }}</span
          >
          <div>
            <h2>{{ managed ? row.applicant.displayName : row.circleName }}</h2>
            <p>
              {{
                managed
                  ? '@' + row.applicant.username
                  : '以 ' + row.applicant.displayName + ' 的身份申请'
              }}
            </p>
          </div>
        </div>
        <span class="join-status" :class="'join-state-' + row.status.toLowerCase()"
          ><Clock3 v-if="row.status === 'PENDING'" :size="13" />{{ joinStatus[row.status] }}</span
        >
      </header>
      <div class="join-message">
        <span>申请说明</span>
        <p>{{ row.message }}</p>
      </div>
      <p v-if="row.reviewNote" class="join-review-note">处理说明：{{ row.reviewNote }}</p>
      <p v-if="!managed" class="field-hint">
        {{
          row.status === 'APPROVED' && !row.currentMember
            ? '你已不在这个圈子中，历史通过记录不会恢复入圈权限。'
            : joinDescription[row.status]
        }}
      </p>
      <footer>
        <div class="field-hint">
          <span>提交于 {{ row.createdAt ? joinDate(row.createdAt) : '刚刚' }}</span
          ><span v-if="row.resolvedAt"> · 处理于 {{ joinDate(row.resolvedAt) }}</span
          ><span v-if="row.status === 'PENDING'"> · {{ joinDate(row.expiresAt) }} 前有效</span>
        </div>
        <div
          v-if="managed && row.status === 'PENDING' && circle?.status === 'ACTIVE'"
          class="join-request-actions"
        >
          <button class="button" :disabled="!!busy" @click="reject(row)">拒绝</button>
          <button
            class="button button-primary"
            :disabled="!!busy"
            :aria-label="'通过' + row.applicant.displayName + '的申请'"
            @click="decide(row, 'APPROVE')"
          >
            <LoaderCircle v-if="busy === row.id" class="spinner" :size="15" /><Check
              v-else
              :size="15"
            />通过申请
          </button>
        </div>
        <button
          v-if="!managed && row.status === 'PENDING'"
          class="button"
          :disabled="!!busy"
          @click="withdraw(row)"
        >
          撤回申请
        </button>
        <RouterLink
          v-if="!managed && row.currentMember"
          :to="'/circles/' + row.circleId"
          class="button button-primary"
          >进入圈子<ArrowRight :size="15"
        /></RouterLink>
      </footer>
    </article>
  </section>
  <EmptyState
    v-if="!loading && !error && !items.length"
    :title="
      managed
        ? filter === 'PENDING'
          ? '暂时没有待处理的申请'
          : '还没有处理记录'
        : '还没有入圈申请'
    "
    :text="
      managed
        ? '朋友通过邀请提交申请后，会出现在这里。'
        : '打开朋友发来的邀请，介绍一下自己，就能提交申请。'
    "
  />
  <button
    v-if="cursor"
    class="button w-full mt-5"
    :disabled="loading || !!busy"
    @click="load(true)"
  >
    查看更多申请
  </button>
  <BaseModal
    :open="!!rejection"
    title="拒绝这次申请"
    :busy="rejecting"
    @close="rejection = undefined"
  >
    <p class="field-hint">
      {{ rejection?.applicant.displayName }} 将看到申请未通过。需要重新申请时，请发送新的邀请。
    </p>
    <form class="space-y-4 mt-5" @submit.prevent="submitRejection">
      <label class="field"
        ><span class="field-label">处理说明 <span class="field-hint">（可选）</span></span
        ><textarea
          v-model="note"
          class="input !min-h-24"
          maxlength="200"
          placeholder="给对方留一句说明"
          :disabled="rejecting"
        />
      </label>
      <p v-if="actionError" role="alert" class="error-text">{{ actionError }}</p>
      <div class="flex justify-end gap-3">
        <button type="button" class="button" :disabled="rejecting" @click="rejection = undefined">
          暂不处理</button
        ><button type="submit" class="button button-danger" :disabled="rejecting">
          <LoaderCircle v-if="rejecting" :size="15" class="spinner" />确认拒绝
        </button>
      </div>
    </form>
  </BaseModal>
</template>
