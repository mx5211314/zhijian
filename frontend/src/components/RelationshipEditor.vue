<script setup lang="ts">
import AppSelect from './AppSelect.vue'
import { computed, nextTick, ref, watch } from 'vue'
import BaseModal from './BaseModal.vue'
import SaveFeedback from './SaveFeedback.vue'
import { useSaveState } from '../composables/use-save-state'
import { errorMessage } from '../lib/api'
import { relationshipsApi, type RelationshipArchive, type RelationshipInput, type RelationshipPerson } from '../lib/relationships-api'

const props = defineProps<{ open: boolean; archive?: RelationshipArchive }>()
const emit = defineEmits<{ close: []; saved: [archive: RelationshipArchive] }>()
const name = ref(''), friendId = ref<number | null>(null), date = ref(''), place = ref('')
const visibility = ref<'PRIVATE' | 'FRIEND'>('PRIVATE')
const people = ref<RelationshipPerson[]>([]), peopleError = ref(''), error = ref('')
const changedFriend = computed(() => !!props.archive && props.archive.friendUserId !== friendId.value)
const snapshot = () => JSON.stringify([name.value, friendId.value, date.value, place.value, visibility.value])
const state = useSaveState({ active: () => props.open, identity: () => props.archive?.id, snapshot, retry: save })
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
async function loadPeople() {
  peopleError.value = ''
  try { people.value = await relationshipsApi.people() } catch (cause) { peopleError.value = errorMessage(cause) }
}
watch(() => props.open, async open => {
  if (!open) return
  name.value = props.archive?.friendName ?? ''; friendId.value = props.archive?.friendUserId ?? null
  date.value = props.archive?.firstMetOn ?? ''; place.value = props.archive?.firstMetPlace ?? ''
  visibility.value = props.archive?.meetingVisibility ?? 'PRIVATE'; error.value = ''
  await nextTick(); state.reset(); void loadPeople()
})
async function close() { if (await state.confirmClose()) emit('close') }
async function save() {
  if (!name.value.trim() || !state.start()) return
  error.value = ''
  const input: RelationshipInput = { friendName: name.value.trim(), friendUserId: friendId.value,
    firstMetOn: date.value || null, firstMetPlace: place.value.trim(),
    meetingVisibility: changedFriend.value ? 'PRIVATE' : visibility.value, revision: props.archive?.revision ?? 0 }
  try {
    const saved = props.archive ? await relationshipsApi.edit(props.archive.id, input) : await relationshipsApi.create(input)
    state.succeed(); emit('saved', saved); emit('close')
  } catch (cause) { error.value = errorMessage(cause); state.fail(cause) }
}
</script>

<template>
  <BaseModal :open="open" :title="archive ? '编辑朋友档案' : '为朋友建一份档案'" :busy="state.saving.value" @close="close">
    <form class="relationship-form" @submit.prevent="save">
      <p class="relationship-hint">从第一次遇见开始，把在意的小事慢慢记下来。</p>
      <fieldset :disabled="state.saving.value">
        <label>朋友的称呼<input v-model="name" required maxlength="80" autocomplete="off" placeholder="你习惯怎样叫这位朋友" /></label>
        <label>关联圈友（可选）<AppSelect v-model="friendId">
          <option :value="null">暂不关联，只为自己记录</option>
          <option v-if="archive?.friendUserId && !people.some(p => p.id === archive?.friendUserId)" :value="archive.friendUserId">原关联朋友（当前无法分享）</option>
          <option v-for="person in people" :key="person.id" :value="person.id">{{ person.displayName }}</option>
        </AppSelect></label>
        <p v-if="peopleError" role="alert">{{ peopleError }} <button type="button" class="text-link" @click="loadPeople">重试圈友列表</button></p>
        <p v-if="changedFriend" class="relationship-callout">更换关联朋友后，初识信息和全部条目都会恢复为只自己可见。保存后可重新选择分享内容。</p>
        <div class="relationship-form-row">
          <label>第一次认识的日期<input v-model="date" type="date" min="0001-01-01" :max="today" /></label>
          <label>第一次认识的地点<input v-model="place" maxlength="200" placeholder="一间教室、一座城市……" /></label>
        </div>
        <p class="relationship-hint">记不清日期也没关系，可以先留空。</p>
        <label>初识信息可见范围<AppSelect v-model="visibility" :disabled="!friendId || changedFriend">
          <option value="PRIVATE">只自己可见</option><option value="FRIEND">也给这位朋友看</option>
        </AppSelect></label>
        <p class="relationship-hint">朋友的称呼只留在你的档案里；其他内容可逐条选择是否分享。</p>
      </fieldset>
      <p v-if="error" class="relationship-error" role="alert">{{ error }}</p>
      <SaveFeedback :state="state" />
      <div class="relationship-actions"><button type="button" class="button button-secondary" :disabled="state.saving.value" @click="close">取消</button><button class="button" :disabled="state.saving.value || !name.trim()">{{ state.saving.value ? '保存中…' : '保存档案' }}</button></div>
    </form>
  </BaseModal>
</template>
