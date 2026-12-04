<script setup lang="ts">
import AppSelect from './AppSelect.vue'
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { Eye, FilePenLine, LoaderCircle } from '@lucide/vue'
import axios from 'axios'
import BaseModal from './BaseModal.vue'
import { useSaveState } from '../composables/use-save-state'
import SaveFeedback from './SaveFeedback.vue'
import DatePicker from './DatePicker.vue'
import { api, errorMessage } from '../lib/api'
import { helpApi, type HelpSummary } from '../lib/help'
import { activityRequestKey, beijingInput } from '../lib/activity-time'
import { fullDate } from '../lib/format'
import { useConfirmationStore } from '../stores/confirmation'
import type { AdminAnnouncement, AnnouncementContent } from '../types'

const props = defineProps<{ open: boolean; announcement?: AdminAnnouncement }>()
const emit = defineEmits<{ close: []; saved: [item: AdminAnnouncement] }>()
const confirmation = useConfirmationStore()
const content = reactive<AnnouncementContent>({
  title: '',
  summary: '',
  body: '',
  kind: 'UPDATE',
  occurredOn: '',
  historical: false,
  helpArticleId: null,
})
const helpArticles = ref<HelpSummary[]>([]), helpError = ref('')
async function loadHelp() {
  helpError.value = ''
  try { helpArticles.value = await helpApi.list() }
  catch { helpError.value = '帮助文档未能读取，可以重试。'; helpArticles.value = [] }
}
const busy = ref(false),
  preview = ref(false),
  error = ref(''),
  conflict = ref(false),
  baseline = ref(''),
  requestKey = ref('')
const snapshot = computed(() => JSON.stringify(content))
let serial = 0
let pending: { content: AnnouncementContent; key: string } | undefined
watch(
  () => props.open,
  (open) => {
    serial++
    busy.value = false
    if (!open) return
    void loadHelp()
    Object.assign(
      content,
      props.announcement
        ? {
            title: props.announcement.title,
            summary: props.announcement.summary,
            body: props.announcement.body,
            kind: props.announcement.kind,
            occurredOn: props.announcement.occurredOn,
            historical: props.announcement.historical,
            helpArticleId: props.announcement.helpArticleId ?? null,
          }
        : {
            title: '',
            summary: '',
            body: '',
            kind: 'UPDATE',
            occurredOn: beijingInput(Date.now()).slice(0, 10),
            historical: false,
            helpArticleId: null,
          },
    )
    requestKey.value = activityRequestKey()
    pending = undefined
    baseline.value = snapshot.value
    preview.value = false
    error.value = ''
    conflict.value = false
  },
  { immediate: true },
)
onBeforeUnmount(() => serial++)
async function save() {
  if (busy.value || conflict.value) return
  if (!content.title.trim() || !content.body.trim()) {
    error.value = '请填写公告标题和正文。'
    return
  }
  const request = serial
  if (!saveState.start()) return
  busy.value = true
  error.value = ''
  try {
    const normalized = {
      ...content,
      title: content.title.trim(),
      summary: content.summary.trim(),
      body: content.body.trim(),
    }
    let saved: AdminAnnouncement
    if (props.announcement)
      saved = await api.editAnnouncement(
        props.announcement.id,
        normalized,
        props.announcement.revision,
      )
    else {
      pending ??= { content: normalized, key: requestKey.value }
      saved = await api.createAnnouncement(pending.content, pending.key)
    }
    if (request !== serial) return
    saveState.succeed()
    pending = undefined
    baseline.value = snapshot.value
    emit('saved', saved)
  } catch (cause) {
    if (request !== serial) return
    saveState.fail(cause)
    error.value = errorMessage(cause)
    if (axios.isAxiosError(cause) && cause.response && cause.response.status < 500) {
      pending = undefined
      conflict.value = cause.response.status === 409
    }
    if (pending) error.value += '\n提交结果未确认，重试保存会使用同一个请求，不会重复新建公告。'
  } finally {
    if (request === serial) busy.value = false
  }
}
async function close() {
  if (busy.value) return
  if (
    snapshot.value !== baseline.value &&
    !(await confirmation.ask({
      title: pending ? '返回公告列表核对？' : '放弃未保存的公告？',
      message: pending
        ? '上次提交可能已保存，请先查看列表，不要重复新建。'
        : '关闭会丢失这次未保存的内容。',
      confirmLabel: pending ? '返回列表' : '放弃修改',
      cancelLabel: '继续编辑',
      tone: 'danger',
    }))
  )
    return
  emit('close')
}
const saveState = useSaveState({ snapshot: () => snapshot.value, active: () => props.open,
  identity: () => props.announcement?.id, busy, canRetry: () => !conflict.value, retry: save })
</script>
<template>
  <BaseModal
    mobile-full-screen
    :open="open"
    :title="announcement ? '编辑公告' : '写一条公告'"
    :wide="true"
    :busy="busy"
    class="announcement-editor"
    @close="close"
  >
    <form :aria-busy="busy" @submit.prevent="save" class="announcement-editor-form">
      <div class="announcement-editor-switch">
        <p>
          {{
            announcement?.status === 'PUBLISHED'
              ? '保存后会更新已发布内容，并重新提醒用户。'
              : '先保存草稿，再确认发布。所有登录用户都能看到已发布公告。'
          }}
        </p>
        <button type="button" class="button" @click="preview = !preview">
          <Eye v-if="!preview" :size="16" /><FilePenLine v-else :size="16" />{{
            preview ? '继续编辑' : '预览效果'
          }}
        </button>
      </div>
      <div v-if="preview" class="announcement-preview-paper">
        <span
          >{{ content.kind === 'UPDATE' ? '功能更新' : '站点通知' }} ·
          {{ fullDate(content.occurredOn) }}</span
        >
        <h3>{{ content.title || '公告标题' }}</h3>
        <p>{{ content.body || '在这里写下想告诉大家的内容。' }}</p>
        <small v-if="content.historical">历史更新补录，实际发布时间以发布操作为准。</small>
      </div>
      <fieldset v-else :disabled="busy" class="announcement-editor-fields">
        <label class="field"
          ><span class="field-label">公告标题</span
          ><input
            v-model="content.title"
            class="input"
            required
            maxlength="100"
            autofocus
            placeholder="例如：小活动上线，约好下一次见面" /></label
        ><label class="field"
          ><span class="field-label">一句话摘要</span
          ><input
            v-model="content.summary"
            class="input"
            maxlength="240"
            placeholder="在通知预览里说明这次更新"
        /></label>
        <div class="announcement-editor-meta">
          <label class="field"
            ><span class="field-label">类型</span
            ><AppSelect v-model="content.kind" class="input">
              <option value="UPDATE">功能更新</option>
              <option value="NOTICE">站点通知</option>
            </AppSelect></label
          ><DatePicker
            v-model="content.occurredOn"
            label="功能 / 公告日期"
            min="2000-01-01"
            :max="beijingInput(Date.now()).slice(0, 10)"
            :disabled="busy"
          />
        </div>
        <label class="field"><span class="field-label">关联帮助文档（选填）</span><AppSelect v-model="content.helpArticleId" class="input"><option :value="null">不关联帮助文档</option><option v-if="content.helpArticleId && !helpArticles.some(item => item.id === content.helpArticleId)" :value="content.helpArticleId">原文档已下线或暂不可用，请重新选择</option><option v-for="item in helpArticles" :key="item.id" :value="item.id">{{ item.title }}</option></AppSelect><small class="field-hint">发布后，读者可从公告直接打开对应操作说明。</small></label>
        <p v-if="helpError" class="field-hint">{{ helpError }}<button class="text-link" type="button" @click="loadHelp">重新读取帮助文档</button></p>
        <label class="field"
          ><span class="field-label">公告正文</span
          ><textarea
            v-model="content.body"
            class="input"
            required
            maxlength="10000"
            rows="8"
            placeholder="说明增加了什么、在哪里使用，以及需要大家注意的事项。"
          /></label
        ><label class="announcement-history-check"
          ><input v-model="content.historical" type="checkbox" />这是此前功能的历史补录<span
            >只用于补齐更新时间线，不修改真实发布时间。</span
          ></label
        >
      </fieldset>
      <SaveFeedback :state="saveState" />
      <p v-if="error" class="error-text" role="alert">{{ error }}</p>
      <p v-if="conflict" class="field-hint">
        请返回列表读取最新公告，保留你的修改后重新编辑，避免覆盖别人的更新。
      </p>
      <div class="modal-footer">
        <button type="button" class="button" :disabled="busy" @click="close">返回列表</button
        ><button type="submit" class="button button-primary" :disabled="busy || conflict">
          <LoaderCircle v-if="busy" :size="16" class="spinner" />{{
            saveState.label(announcement ? '保存修改' : '保存草稿')
          }}
        </button>
      </div>
    </form>
  </BaseModal>
</template>
