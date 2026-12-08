<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import { AtSign, LoaderCircle, X } from '@lucide/vue'
import { errorMessage } from '../lib/api'
import { interactions } from '../lib/circle-interactions'
import { useAuthStore } from '../stores/auth'
import type { Member } from '../types'
const props = defineProps<{ circleId?: number; disabled?: boolean }>()
const selected = defineModel<number[]>({ required: true })
const auth = useAuthStore()
const open = ref(false), loading = ref(false), error = ref(''), search = ref('')
const trigger = ref<HTMLButtonElement>()
const optionsId = useId()
async function closeOptions() {
  open.value = false
  await nextTick()
  trigger.value?.focus({ preventScroll: true })
}
function keyboard(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !open.value || event.defaultPrevented) return
  event.preventDefault()
  event.stopPropagation()
  void closeOptions()
}
const members = ref<Member[]>([])
let request = 0
watch(() => props.circleId, () => { request++; members.value = []; error.value = ''; open.value = false; loading.value = false })
const available = computed(() => members.value.filter(m => m.user.id !== auth.user?.id && `${m.user.displayName} ${m.user.username}`.toLocaleLowerCase().includes(search.value.toLocaleLowerCase())))
const names = computed(() => selected.value.map(id => ({ id, name: members.value.find(m => m.user.id === id)?.user.displayName ?? '圈友' })))
async function toggle() {
  open.value = !open.value
  if (!open.value || !props.circleId || members.value.length) return
  const serial = ++request
  loading.value = true; error.value = ''
  try { const rows = await interactions.members(props.circleId); if (serial === request) members.value = rows }
  catch (cause) { if (serial === request) error.value = errorMessage(cause) }
  finally { if (serial === request) loading.value = false }
}
function select(id: number) {
  selected.value = selected.value.includes(id) ? selected.value.filter(value => value !== id) : [...selected.value, id]
}
</script>
<template>
  <div v-if="circleId" class="mention-picker" @keydown="keyboard">
    <div class="flex flex-wrap items-center gap-2">
      <button ref="trigger" type="button" class="text-link" :disabled="disabled" :aria-expanded="open" :aria-controls="optionsId" @click="toggle"><AtSign :size="14" />@圈友<span v-if="selected.length">（{{ selected.length }}/20）</span></button>
      <button v-for="item in names" :key="item.id" type="button" class="mention-chip" :disabled="disabled" :aria-label="'移除提及' + item.name" @click="select(item.id)">@{{ item.name }}<X :size="11" /></button>
    </div>
    <section v-if="open" :id="optionsId" class="mention-options" aria-label="选择提及的圈友">
      <input v-model="search" class="input" aria-label="搜索圈友" placeholder="搜索圈友名字或账号" maxlength="60" :disabled="disabled" @keydown.enter.prevent />
      <p v-if="error" class="error-text" role="alert">{{ error }}<button type="button" class="text-link" @click="open = false; toggle()">重试</button></p>
      <p :aria-busy="loading" role="status" v-if="loading" class="field-hint flex gap-2"><LoaderCircle :size="14" class="spinner" />正在查找圈友…</p>
      <div class="mention-member-list">
        <label v-for="member in available" :key="member.user.id" class="mention-member"><input type="checkbox" :checked="selected.includes(member.user.id)" :disabled="disabled || (!selected.includes(member.user.id) && selected.length >= 20)" @change="select(member.user.id)" /><span>{{ member.user.displayName }}<small>@{{ member.user.username }}</small></span></label>
      </div>
      <p v-if="!loading && !error && !available.length" class="field-hint">没有找到可选的圈友。</p>
      <p class="field-hint">发布后通知所选圈友，最多 20 位。</p>
      <button type="button" class="text-link" :disabled="disabled" @click="closeOptions">选好了</button>
    </section>
  </div>
</template>

<style scoped>
.mention-picker button, .mention-picker .mention-member { min-height: 44px; }
.mention-options .input { min-height: 44px; }
</style>
