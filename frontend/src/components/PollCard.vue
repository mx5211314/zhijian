<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { Check, Clock3, LoaderCircle, RefreshCw } from '@lucide/vue'
import type { CirclePoll } from '../types'
import { interactions, interactionAccessLost } from '../lib/circle-interactions'
import { errorMessage } from '../lib/api'
import { useSpaceStore } from '../stores/space'
const props = defineProps<{ poll: CirclePoll }>()
const emit = defineEmits<{ update: [poll: CirclePoll]; unavailable: [id: number] }>()
const space = useSpaceStore(), selected = ref<number[]>([]), busy = ref(false), error = ref(''), currentTime = ref(Date.now())
watch(() => props.poll, (poll, previous) => {
  const hasDraft = !!previous && [...selected.value].sort().join(',') !== [...previous.myOptionIds].sort().join(',')
  selected.value = hasDraft && poll.canVote ? selected.value.filter(id => poll.options.some(option => option.id === id)) : [...poll.myOptionIds]
}, { immediate: true })
const timer = setInterval(() => { currentTime.value = Date.now() }, 1000)
onBeforeUnmount(() => clearInterval(timer))
const expired = computed(() => props.poll.closed || currentTime.value >= Date.parse(props.poll.closesAt))
const changed = computed(() => [...selected.value].sort().join(',') !== [...props.poll.myOptionIds].sort().join(','))
const closesLabel = computed(() => new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(props.poll.closesAt)))
function choose(id: number) {
  if (busy.value || !props.poll.canVote || expired.value) return
  selected.value = props.poll.multiple ? selected.value.includes(id) ? selected.value.filter(value => value !== id) : [...selected.value, id] : [id]
}
async function refresh() {
  if (busy.value) return
  busy.value = true; error.value = ''
  try { emit('update', await interactions.poll(props.poll.circleId, props.poll.id)) }
  catch (cause) { error.value = errorMessage(cause); if (interactionAccessLost(cause)) emit('unavailable', props.poll.id) }
  finally { busy.value = false }
}
async function submit() {
  if (busy.value || !selected.value.length || !changed.value || !props.poll.canVote || expired.value) return
  busy.value = true; error.value = ''
  const modifying = props.poll.myOptionIds.length > 0
  try { emit('update', await interactions.vote(props.poll.circleId, props.poll.id, selected.value, props.poll.ballotRevision)); space.message(modifying ? '投票选择已更新' : '投票已提交') }
  catch (cause) { error.value = errorMessage(cause); if (interactionAccessLost(cause)) emit('unavailable', props.poll.id) }
  finally { busy.value = false }
}
function percent(votes: number | null) { return props.poll.participantCount ? Math.round((votes ?? 0) / props.poll.participantCount * 100) : 0 }
</script>
<template>
  <article class="paper-panel poll-card" :data-poll-id="poll.id">
    <div class="flex justify-between items-start gap-3"><div class="min-w-0"><span class="section-kicker">圈内投票 · {{ poll.multiple ? '多选' : '单选' }}</span><h3 class="poll-question">{{ poll.question }}</h3></div><span class="poll-status" :class="{ closed: expired }">{{ expired ? '已截止' : '进行中' }}</span></div>
    <p class="field-hint mb-3">{{ poll.creator.displayName }} 发起 · {{ poll.allowChange ? '截止前可改票' : '提交后不可改票' }}</p>
    <form :aria-busy="busy" @submit.prevent="submit">
      <fieldset :disabled="busy || !poll.canVote || expired" class="poll-options" :aria-label="poll.question">
        <label v-for="option in poll.options" :key="option.id" class="poll-option" :class="{ chosen: selected.includes(option.id) }">
          <span v-if="poll.resultsVisible" class="poll-result-bar" :style="{ width: percent(option.voteCount) + '%' }" />
          <input :type="poll.multiple ? 'checkbox' : 'radio'" :name="'poll-' + poll.id" :checked="selected.includes(option.id)" @change="choose(option.id)" />
          <span class="poll-option-label">{{ option.label }}<Check v-if="poll.myOptionIds.includes(option.id)" :size="13" /><span v-if="poll.myOptionIds.includes(option.id)" class="poll-vote-state">原已投</span><span v-else-if="selected.includes(option.id)" class="poll-vote-state pending">待提交</span></span>
          <span v-if="poll.resultsVisible" class="poll-count">{{ option.voteCount }} 票 · {{ percent(option.voteCount) }}%</span>
        </label>
      </fieldset>
      <p v-if="!poll.resultsVisible" class="field-hint mt-3">{{ poll.resultsVisibility === 'AFTER_CLOSE' ? '截止后公布结果' : '投票后查看结果' }}</p>
      <p v-if="changed" class="field-hint mt-2">{{ poll.myOptionIds.length ? '修改尚未提交' : '选择尚未提交' }} · 点击按钮后才会记录</p>
      <p v-if="poll.resultsVisible" class="field-hint mt-3">{{ poll.participantCount }} 人参与{{ poll.multiple ? ' · 每项比例按参与人数计算' : '' }}</p>
      <p v-if="error" class="error-text mt-3" role="alert">{{ error }}</p>
      <footer class="poll-footer"><span class="field-hint flex items-center gap-1"><Clock3 :size="13" />{{ closesLabel }} 截止（北京时间）</span><div class="flex gap-2"><button type="button" class="icon-button" aria-label="刷新投票" :disabled="busy" @click="refresh"><RefreshCw :size="14" /></button><button v-if="poll.canVote && !expired" class="button button-primary button-small" type="submit" :disabled="busy || !selected.length || !changed"><LoaderCircle v-if="busy" :size="14" class="spinner" />{{ poll.myOptionIds.length ? '修改选择' : '提交投票' }}</button><span v-else-if="poll.myOptionIds.length" class="field-hint self-center">已投票</span></div></footer>
    </form>
  </article>
</template>
