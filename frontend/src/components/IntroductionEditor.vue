<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { LoaderCircle } from '@lucide/vue'
import { errorMessage } from '../lib/api'
import { circleWelcome, welcomeAccessLost, welcomeConflict, type IntroductionCard, type IntroductionInput, type MyIntroduction } from '../lib/circle-welcome'
import { useConfirmationStore } from '../stores/confirmation'
import { useSaveState } from '../composables/use-save-state'
import SaveFeedback from './SaveFeedback.vue'
const props = defineProps<{ circleId: number; card?: IntroductionCard | null; revision: number; defaultName: string }>()
const emit = defineEmits<{ saved: [result: MyIntroduction]; close: []; unavailable: []; reload: [] }>()
const confirmation = useConfirmationStore()
const form = ref<IntroductionInput>({ name: '', relationship: '', about: '', interests: '', consent: false, revision: 0 })
const busy = ref(false), error = ref(''), conflicted = ref(false)
let generation = 0
watch(() => props.circleId, () => {
  generation++; busy.value = conflicted.value = false; error.value = ''
  form.value = { name: props.card?.name ?? props.defaultName, relationship: props.card?.relationship ?? '', about: props.card?.about ?? '', interests: props.card?.interests ?? '', consent: false, revision: props.revision }
}, { immediate: true })
onBeforeUnmount(() => generation++)
async function save() {
  if (busy.value || conflicted.value) return
  if (!form.value.name.trim()) { error.value = '请填写你在圈内的称呼'; return }
  if (!form.value.consent) { error.value = '请确认愿意将介绍展示给圈内成员'; return }
  const version = generation, target = props.circleId
  if (!saveState.start()) return
  busy.value = true; error.value = ''
  try {
    const result = await circleWelcome.introduce(target, { ...form.value })
    if (version === generation) { saveState.succeed(); emit('saved', result) }
  } catch (cause) {
    if (version !== generation) return
    saveState.fail(cause)
    error.value = errorMessage(cause); conflicted.value = welcomeConflict(cause)
    if (welcomeAccessLost(cause)) emit('unavailable')
  } finally { if (version === generation) busy.value = false }
}
async function reload() {
  if (await confirmation.ask({ title: '载入最新介绍？', message: '未保存的修改会清空，可以先复制需要保留的文字。', confirmLabel: '载入最新内容' })) emit('reload')
}
async function close() {
  if (await saveState.confirmClose()) emit('close')
}
const saveState = useSaveState({ snapshot: () => JSON.stringify(form.value), identity: () => props.circleId,
  busy, canRetry: () => !conflicted.value, retry: save })
</script>
<template>
  <form :aria-busy="busy" class="welcome-intro-form" aria-label="自我介绍卡" @submit.prevent="save">
    <fieldset :disabled="busy" class="welcome-fields">
      <label class="field"><span class="field-label">圈内称呼</span><input v-model="form.name" class="input" maxlength="40" required /></label>
      <label class="field"><span class="field-label">我与大家的关系（选填）</span><input v-model="form.relationship" class="input" maxlength="150" placeholder="你是怎么认识这里的朋友的？" /></label>
      <label class="field"><span class="field-label">关于我（选填）</span><textarea v-model="form.about" class="input" rows="4" maxlength="600" placeholder="几句话就好，聊聊最近的生活。" /></label>
      <label class="field"><span class="field-label">兴趣与爱好（选填）</span><input v-model="form.interests" class="input" maxlength="200" placeholder="散步、摄影，或者一起吃顿饭" /></label>
      <label class="welcome-consent"><input v-model="form.consent" type="checkbox" required /><span>我愿意将这张介绍卡展示给圈内成员，之后可随时修改或撤下。</span></label>
    </fieldset>
    <SaveFeedback :state="saveState" />
    <p v-if="error" role="alert" class="error-text mt-4">{{ error }}</p>
    <div class="welcome-form-actions"><button v-if="conflicted" class="button" type="button" @click="reload">载入最新介绍</button><button type="button" class="button" :disabled="busy" @click="close">先不发布</button><button class="button button-primary" type="submit" :disabled="busy || conflicted"><LoaderCircle v-if="busy" :size="15" class="spinner" />{{ saveState.label(props.card ? '更新介绍卡' : '发布介绍卡') }}</button></div>
  </form>
</template>
