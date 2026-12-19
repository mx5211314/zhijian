<script setup lang="ts">
import AppSelect from './AppSelect.vue'
import { computed, nextTick, onMounted, reactive, ref, useId, watch } from 'vue'
import { Bell, BellOff, Clock3, LoaderCircle, Mail, Settings2 } from '@lucide/vue'
import { errorMessage } from '../lib/api'
import { notificationPreferences, type NotificationPreferenceView, type NotificationSettings, type MutedCircle } from '../lib/notification-preferences'
import { useNotificationPreferenceStore } from '../stores/notification-preferences'
import BaseModal from './BaseModal.vue'
import { useSaveState } from '../composables/use-save-state'
import SaveFeedback from './SaveFeedback.vue'
import axios from 'axios'

const emit = defineEmits<{ close: [] }>()
const alerts = useNotificationPreferenceStore()
const data = ref<NotificationPreferenceView>()
const form = ref<NotificationSettings>()
const loading = ref(false), busy = ref(false), error = ref(''), message = ref('')
const conflict = ref(false)
const duration = reactive<Record<number, number>>({})
const dirty = computed(() => !!data.value && JSON.stringify(form.value) !== JSON.stringify(data.value.settings))
const emailReady = computed(() => !!data.value?.emailAvailable && !!data.value.emailVerified)
const section = ref('categories'), scrollArea = ref<HTMLElement>()
const formId = 'notification-settings-' + useId()
const sections = [
  { id: 'categories', label: '消息类型', icon: Settings2, description: '选择哪些互动需要提醒你。' },
  { id: 'channels', label: '接收方式', icon: Bell, description: '站内角标、邮件和公告分别设置。' },
  { id: 'quiet', label: '安静时段', icon: Clock3, description: '给自己留一段不被打扰的时间。' },
  { id: 'circles', label: '圈子免打扰', icon: BellOff, description: '按圈子暂停提醒，选择后立即生效。' },
]
const currentSection = computed(() => sections.find(item => item.id === section.value)!)
async function selectSection(id: string) {
  section.value = id
  await nextTick()
  scrollArea.value?.scrollTo({ top: 0 })
}
const categories = [
  { key: 'commentEnabled', label: '评论', description: '朋友在你的记录下留言' },
  { key: 'replyEnabled', label: '回复', description: '朋友回应你的评论' },
  { key: 'mentionEnabled', label: '@提及', description: '有人在记录或互动中提到你' },
  { key: 'contributionEnabled', label: '共同补充', description: '朋友为回忆补上一个视角' },
  { key: 'activityEnabled', label: '活动', description: '已报名活动的开始与变更消息' },
  { key: 'anniversaryEnabled', label: '纪念日', description: '你订阅的圈子纪念日提醒' },
] as const
onMounted(load)
async function load() {
  loading.value = true
  error.value = ''
  message.value = ''
  conflict.value = false
  try {
    data.value = await notificationPreferences.get()
    form.value = { ...data.value.settings }
  } catch (cause) { error.value = errorMessage(cause) }
  finally { loading.value = false }
}
async function save() {
  if (!form.value || busy.value || !dirty.value) return
  error.value = message.value = ''
  if (form.value.quietEnabled && form.value.quietStart === form.value.quietEnd) {
    error.value = '安静时段的开始和结束时间不能相同'
    return
  }
  if (!saveState.start()) return
  busy.value = true
  try {
    data.value = await notificationPreferences.save({ ...form.value })
    form.value = { ...data.value.settings }
    saveState.succeed()
    message.value = '提醒设置已保存'
    await alerts.refresh()
  } catch (cause) {
    saveState.fail(cause)
    error.value = errorMessage(cause)
    conflict.value = axios.isAxiosError(cause) && cause.response?.status === 409
  }
  finally { busy.value = false }
}
async function mute(circle: MutedCircle) {
  if (busy.value) return
  busy.value = true
  error.value = message.value = ''
  try {
    const result = circle.muted
      ? await notificationPreferences.unmute(circle.circleId)
      : await notificationPreferences.mute(circle.circleId, duration[circle.circleId] ?? 480)
    // 圈子设置单独保存，不覆盖尚未保存的分类及渠道选择。
    if (data.value) data.value.circles = result.circles
    message.value = circle.muted ? '已恢复这个圈子的提醒' : '已暂停这个圈子的提醒，消息仍可查看'
    await alerts.refresh()
  } catch (cause) { error.value = errorMessage(cause) }
  finally { busy.value = false }
}
function until(circle: MutedCircle) {
  if (!circle.mutedUntil) return '手动恢复前暂停'
  return '暂停至 ' + new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: form.value?.timeZone ?? 'Asia/Shanghai' }).format(new Date(circle.mutedUntil))
}
const saveState = useSaveState({ snapshot: () => JSON.stringify(form.value), active: () => !!form.value,
  busy: () => busy.value || loading.value, canRetry: () => !conflict.value, retry: save })
watch(() => data.value?.settings, () => saveState.reset(), { flush: 'post' })
async function close() { if (await saveState.confirmClose()) emit('close') }
</script>

<template>
  <BaseModal :open="true" title="提醒设置" class="notification-settings-modal" :busy="busy" @close="close">
    <div class="notification-settings">
      <div class="settings-top">
        <p class="settings-description">暂停提醒后，消息仍保留在通知中心。</p>
        <nav class="settings-sections" aria-label="提醒设置分区">
          <button v-for="item in sections" :key="item.id" type="button" :aria-pressed="section === item.id" :class="{ selected: section === item.id }" @click="selectSection(item.id)"><component :is="item.icon" :size="17" aria-hidden="true" />{{ item.label }}</button>
        </nav>
      </div>
      <div ref="scrollArea" class="settings-content" tabindex="0" aria-label="提醒设置内容">
      <header class="settings-section-heading"><h3>{{ currentSection.label }}</h3><p>{{ currentSection.description }}</p></header>
      <p :aria-busy="loading" v-if="loading" class="loading" role="status"><LoaderCircle class="spinner" :size="18" />正在读取设置…</p>
      <p v-if="error" class="error-text" role="alert">{{ error }}</p>
      <button v-if="conflict" type="button" class="button button-small" :disabled="busy || loading" @click="load">重新加载最新设置</button>
      <p v-if="message" class="settings-success" role="status">{{ message }}</p>
      <button v-if="!form && !loading" type="button" class="button" @click="load">重新加载设置</button>
      <SaveFeedback :state="saveState" />
      <form :id="formId" :aria-busy="busy || loading" v-if="form && data" @submit.prevent="save">
        <fieldset v-show="section === 'categories'" :disabled="busy || loading">
          <legend>分类提醒</legend>
          <label v-for="category in categories" :key="category.key" class="settings-switch-row">
            <span><strong>{{ category.label }}</strong><small>{{ category.description }}</small></span>
            <input v-model="form[category.key]" type="checkbox" role="switch" :aria-label="category.label + '提醒'" />
          </label>
        </fieldset>
        <fieldset v-show="section === 'channels'" :disabled="busy || loading">
          <legend><Bell :size="16" aria-hidden="true" />提醒方式</legend>
          <label class="settings-switch-row"><span><strong>站内提醒</strong><small>导航与铃铛显示互动、活动和纪念日角标</small></span><input v-model="form.inAppEnabled" type="checkbox" role="switch" aria-label="站内提醒" /></label>
          <label class="settings-switch-row"><span><strong><Mail :size="14" aria-hidden="true" />订阅邮件摘要</strong><small>主动订阅后，将未读消息合并为邮件发送</small></span><input v-model="form.emailEnabled" type="checkbox" role="switch" aria-label="订阅邮件摘要" :disabled="!emailReady && !form.emailEnabled" /></label>
          <p v-if="!data.emailVerified" class="settings-hint">邮件提醒需先<RouterLink to="/security" @click="emit('close')">验证邮箱</RouterLink>，保存订阅后才会发送。</p>
          <p v-else-if="!data.emailAvailable" class="settings-hint">邮件服务暂不可用，可以保留站内提醒，稍后再订阅。</p>
          <p class="settings-hint">邮件只提示新消息数量，不附带圈子私密内容。取消勾选并保存即可退订。</p>
        </fieldset>
        <fieldset v-show="section === 'channels'" :disabled="busy || loading">
          <legend>系统公告 · 独立设置</legend>
          <label class="settings-switch-row"><span><strong>公告站内提醒</strong><small>网站更新和站点消息的未读角标</small></span><input v-model="form.announcementInApp" type="checkbox" role="switch" aria-label="公告站内提醒" /></label>
          <label class="settings-switch-row"><span><strong>订阅公告邮件</strong><small>只订阅保存设置之后的新公告</small></span><input v-model="form.announcementEmail" type="checkbox" role="switch" aria-label="订阅公告邮件" :disabled="!emailReady && !form.announcementEmail" /></label>
        </fieldset>
        <fieldset v-show="section === 'quiet'" :disabled="busy || loading">
          <legend><Clock3 :size="16" aria-hidden="true" />安静时段</legend>
          <label class="settings-switch-row"><span><strong>每天暂停提醒</strong><small>时段内不显示提醒角标，邮件延后发送</small></span><input v-model="form.quietEnabled" type="checkbox" role="switch" aria-label="开启安静时段" /></label>
          <div v-if="form.quietEnabled" class="settings-time-row">
            <label class="field"><span>开始时间</span><input v-model="form.quietStart" class="input" type="time" required /></label>
            <label class="field"><span>结束时间</span><input v-model="form.quietEnd" class="input" type="time" required /></label>
          </div>
          <label class="field settings-field"><span>时间所在地区</span><AppSelect v-model="form.timeZone" class="input" aria-label="时间所在地区"><option value="Asia/Shanghai">北京时间 · 中国</option><option value="Asia/Hong_Kong">香港</option><option value="Asia/Tokyo">东京</option><option value="America/New_York">纽约</option><option value="America/Los_Angeles">洛杉矶</option><option value="Europe/London">伦敦</option><option value="UTC">协调世界时 · UTC</option></AppSelect></label>
          <label class="field settings-field"><span>减少重复提醒</span><AppSelect v-model.number="form.repeatMinutes" class="input" aria-label="减少重复提醒"><option :value="0">不合并提醒</option><option :value="15">15 分钟内合并</option><option :value="30">30 分钟内合并</option><option :value="60">1 小时内合并</option><option :value="180">3 小时内合并</option></AppSelect></label>
          <p class="settings-hint">同一件事的重复角标合并显示，消息逐条保留；邮件按此间隔汇总。</p>
        </fieldset>
      <section v-show="section === 'circles'" class="settings-circles" aria-label="圈子免打扰">
        <h3><BellOff :size="17" aria-hidden="true" />圈子免打扰</h3>
        <p class="settings-description">仅暂停这个圈子的提醒，其他圈子照常。选择后立即生效。</p>
        <div v-for="circle in data.circles" :key="circle.circleId" class="settings-circle">
          <div><strong>{{ circle.circleName }}</strong><small>{{ circle.muted ? until(circle) : '正常接收提醒' }}</small></div>
          <div class="settings-circle-actions"><label v-if="!circle.muted"><span class="sr-only">{{ circle.circleName }}免打扰时长</span><AppSelect :value="duration[circle.circleId] ?? 480" class="input" :disabled="busy" @change="duration[circle.circleId] = Number(($event.target as HTMLSelectElement).value)"><option :value="60">1 小时</option><option :value="480">8 小时</option><option :value="1440">1 天</option><option :value="10080">7 天</option><option :value="0">直到手动恢复</option></AppSelect></label><button class="button button-small" type="button" :disabled="busy" :aria-label="(circle.muted ? '恢复' : '暂停') + circle.circleName + '提醒'" @click="mute(circle)">{{ circle.muted ? '恢复提醒' : '暂停提醒' }}</button></div>
        </div>
        <p v-if="!data.circles.length" class="settings-hint">加入圈子后，可以在这里单独暂停提醒。</p>
      </section>
      </form>
      </div>
      <footer v-if="form" class="settings-save"><span>{{ dirty ? '有尚未保存的更改' : '设置已与账号同步' }}</span><button class="button button-primary" :form="formId" type="submit" :disabled="busy || !dirty"><LoaderCircle v-if="busy" class="spinner" :size="15" />{{ saveState.label('保存提醒设置') }}</button></footer>
    </div>
  </BaseModal>
</template>

<style scoped>
.notification-settings { color: var(--theme-ink); min-width: 0; }
.settings-intro { display: flex; align-items: center; gap: 9px; font-size: 15px; font-weight: 600; }
.settings-description, .settings-hint { font-size: 12px; line-height: 1.6; color: var(--theme-muted); margin-top: 8px; }
.settings-hint a { color: var(--theme-accent); text-decoration: underline; text-underline-offset: 3px; }
.notification-settings fieldset { border: 0; padding: 0; margin: 25px 0 0; min-width: 0; }
.notification-settings legend, .settings-circles h3 { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; padding: 0 0 9px; width: 100%; border-bottom: 1px solid var(--theme-line); }
.settings-switch-row { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 12px 0; cursor: pointer; }
.settings-switch-row span { min-width: 0; }
.settings-switch-row strong, .settings-circle strong { display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 500; overflow-wrap: anywhere; }
.settings-switch-row small, .settings-circle small { display: block; color: var(--theme-muted); font-size: 12px; line-height: 1.55; margin-top: 3px; }
.settings-switch-row input { appearance: none; width: 36px; height: 21px; flex-shrink: 0; border-radius: 20px; background: var(--theme-surface-soft); border: 1px solid transparent; cursor: pointer; position: relative; transition: background .15s; }
.settings-switch-row input::after { content: ''; position: absolute; width: 15px; height: 15px; border-radius: 50%; background: var(--theme-surface); top: 2px; left: 2px; box-shadow: 0 1px 3px #0002; transition: transform .15s; }
.settings-switch-row input:checked { background: var(--theme-accent); }
.settings-switch-row input:checked::after { transform: translateX(15px); }
.settings-switch-row input:disabled { opacity: .5; cursor: default; }
.settings-switch-row input:focus-visible { outline: 3px solid var(--theme-focus); outline-offset: 3px; }
.settings-time-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 10px; }
.settings-time-row .input, .settings-field .input { width: 100%; min-width: 0; }
.settings-field { margin-top: 14px; }
.settings-save { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 22px; flex-wrap: wrap; }
.settings-save > span { color: var(--theme-muted); font-size: 12px; }
.settings-success { padding: 10px 12px; background: var(--theme-surface-soft); border-radius: 10px; color: var(--theme-ink); font-size: 12px; margin-top: 14px; }
.settings-circles { margin-top: 28px; }
.settings-circle { border-bottom: 1px solid var(--theme-line); padding: 14px 0; }
.settings-circle-actions { display: flex; gap: 8px; align-items: center; margin-top: 10px; }
.settings-circle-actions label { flex: 1; min-width: 0; }
.settings-circle-actions .input { width: 100%; font-size: 12px; min-width: 0; }
.settings-circle-actions button { flex-shrink: 0; }
.notification-settings { display: flex; flex-direction: column; min-height: 0; flex: 1; overflow: hidden; }
.settings-top { flex: 0 0 auto; padding: 0 24px 18px; border-bottom: 1px solid var(--theme-line); }
.settings-top > .settings-description { margin: 0 0 14px; color: var(--theme-muted); font-size: 13px; }
.settings-sections { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.settings-sections button { display: flex; align-items: center; justify-content: center; gap: 6px; min-height: 46px; min-width: 0; padding: 8px 6px; border: 1px solid transparent; border-radius: 10px; font-size: 13px; color: var(--theme-ink); }
.settings-sections button.selected { color: var(--theme-on-accent); border-color: var(--theme-accent-line); background: var(--theme-accent); font-weight: 600; }
.settings-sections button:not(.selected):hover { background: var(--theme-accent-soft); }
.settings-sections svg { flex: 0 0 auto; }
.settings-content { padding: 22px 24px; min-height: 0; overflow-y: auto; overscroll-behavior: contain; flex: 1 1 auto; scrollbar-gutter: stable; }
.settings-section-heading { margin-bottom: 18px; }
.settings-section-heading h3 { font-size: 17px; font-weight: 600; color: var(--theme-ink); }
.settings-section-heading p { margin-top: 4px; color: var(--theme-muted); font-size: 13px; }
.notification-settings fieldset { margin-top: 20px; }
.notification-settings fieldset:first-child { margin-top: 0; }
.notification-settings legend { color: var(--theme-ink); font-size: 13px; border-bottom: 0; padding-bottom: 5px; }
.settings-switch-row { min-height: 64px; padding: 12px 14px; margin-top: 8px; border: 1px solid var(--theme-line); border-radius: 8px; background: var(--theme-surface); }
.settings-switch-row:has(input:checked) { border-color: var(--theme-accent-line); background: var(--theme-accent-soft); }
.settings-switch-row strong { font-size: 14px; color: var(--theme-ink); font-weight: 600; }
.settings-switch-row small { color: var(--theme-muted); font-size: 12px; }
.settings-switch-row input { width: 42px; height: 25px; background: var(--theme-surface-soft); }
.settings-switch-row input::after { width: 19px; height: 19px; }
.settings-switch-row input:checked { background: var(--theme-accent); }
.settings-switch-row input:checked::after { transform: translateX(17px); }
.settings-hint, .settings-description { color: var(--theme-muted); }
.settings-circles { margin-top: 0; }
.settings-circles h3 { display: none; }
.settings-circles > .settings-description { margin: 0 0 12px; }
.settings-circle { padding: 14px; border: 1px solid var(--theme-line); border-radius: 8px; margin-top: 10px; }
.settings-save { flex: 0 0 auto; flex-wrap: nowrap; padding: 14px 24px; margin: 0; border-top: 1px solid var(--theme-line); background: var(--theme-surface); }
.settings-save > span { color: var(--theme-muted); font-size: 12px; }
.settings-save > button { min-height: 46px; flex-shrink: 0; }
@media (max-width: 540px) {
  .settings-top { padding: 0 16px 14px; }
  .settings-sections { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .settings-content { padding: 18px 16px; }
  .settings-save { padding: 12px 16px; flex-wrap: wrap; gap: 8px; }
  .settings-save > span { flex-basis: 100%; }
  .settings-save > button { width: 100%; }
  .settings-switch-row { padding: 12px; }
}
@media (max-width: 380px) { .settings-time-row { gap: 8px; } .settings-switch-row { gap: 10px; } }
</style>
