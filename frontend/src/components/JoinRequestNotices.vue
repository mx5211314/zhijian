<script setup lang="ts">
import { ArrowRight, LoaderCircle, UserRoundPlus } from '@lucide/vue'
import { useJoinRequestStore } from '../stores/join-requests'
import { joinStatus } from '../lib/join-request'
defineProps<{ preview?: boolean }>()
const emit = defineEmits<{ navigate: [] }>()
const joins = useJoinRequestStore()
</script>
<template>
  <div class="join-notices">
    <p v-if="joins.error" role="alert" class="error-text">{{ joins.error }}</p>
    <p :aria-busy="joins.loading" v-if="joins.loading && !joins.total" role="status" class="loading">
      <LoaderCircle :size="16" class="spinner" />正在检查申请…
    </p>
    <p v-if="joins.summary.pendingCount" class="field-hint">
      {{ joins.summary.pendingCount }} 条申请等待你确认
    </p>
    <RouterLink
      v-for="row in (preview ? joins.summary.pending.slice(0, 2) : joins.summary.pending)"
      :key="'pending-' + row.id"
      :to="'/circles/' + row.circleId + '/requests?request=' + row.id"
      class="notice-preview-item"
      @click="emit('navigate')"
    >
      <span class="notice-preview-icon"><UserRoundPlus :size="18" /></span
      ><span
        ><strong>{{ row.applicant.displayName }} 想加入 {{ row.circleName }}</strong
        ><span>{{ row.message }}</span
        ><small>等待圈主或管理员确认</small></span
      ><ArrowRight :size="15" />
    </RouterLink>
    <p v-if="joins.summary.resultCount" class="field-hint mt-4">
      {{ joins.summary.resultCount }} 条申请有了新结果
    </p>
    <RouterLink
      v-for="row in (preview ? joins.summary.results.slice(0, Math.max(0, 3 - joins.summary.pending.length)) : joins.summary.results)"
      :key="'result-' + row.id"
      :to="'/join-requests?request=' + row.id"
      class="notice-preview-item unread"
      @click="emit('navigate')"
    >
      <span class="notice-preview-icon"><UserRoundPlus :size="18" /></span
      ><span
        ><strong>{{ row.circleName }} · {{ joinStatus[row.status] }}</strong
        ><span>{{ row.reviewNote || '点击查看申请结果' }}</span></span
      ><ArrowRight :size="15" />
    </RouterLink>
    <p v-if="!joins.loading && !joins.error && !joins.total" class="notice-preview-empty">
      暂时没有待处理申请或新的申请结果。
    </p>
    <button
      v-if="joins.error || !preview"
      class="button button-small mt-3"
      :disabled="joins.loading"
      @click="joins.load()"
    >
      重新检查申请
    </button>
    <RouterLink
      v-if="!preview"
      to="/join-requests"
      class="button ml-3 mt-3"
      @click="emit('navigate')"
      >我的全部申请<ArrowRight :size="14"
    /></RouterLink>
    <RouterLink
      v-if="!preview && joins.summary.pendingCount > 3"
      to="/circles"
      class="button mt-3"
      @click="emit('navigate')"
      >前往圈子处理其他申请</RouterLink
    >
  </div>
</template>
