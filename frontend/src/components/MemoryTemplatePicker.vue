<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import { Plus, Trash2 } from '@lucide/vue'
import {
  BUILT_IN_MEMORY_TEMPLATES,
  deleteMemoryTemplate,
  formatMemoryTemplateBody,
  matchMemoryTemplateBody,
  MEMORY_TEMPLATE_PROMPT_LIMIT,
  MEMORY_TEMPLATE_STORAGE_LIMIT,
  readMemoryTemplates,
  saveMemoryTemplate,
  type MemoryTemplate,
} from '../lib/memory-templates'

const props = defineProps<{
  modelValue: string
  userId: number
  resetKey: number
  disabled?: boolean
  templateMode: boolean
  hasTitle: boolean
}>()
const emit = defineEmits<{
  'update:modelValue': [value: string]
  title: [value: string]
  mode: [value: boolean]
}>()
const customs = ref<MemoryTemplate[]>([])
const selectedId = ref('')
const pendingId = ref('')
const answers = ref<string[]>([])
const error = ref('')
const notice = ref('')
const managerOpen = ref(false)
const managerTrigger = ref<HTMLButtonElement>()
const managerId = useId()
async function closeManager() {
  managerOpen.value = false
  await nextTick()
  managerTrigger.value?.focus({ preventScroll: true })
  const area = managerTrigger.value?.closest('.composer-scroll')
  const box = managerTrigger.value?.getBoundingClientRect(),
    bounds = area?.getBoundingClientRect()
  if (area && box && bounds && box.top < bounds.top + 12)
    area.scrollTop += box.top - bounds.top - 12
  else if (area && box && bounds && box.bottom > bounds.bottom - 12)
    area.scrollTop += box.bottom - bounds.bottom + 12
}
function keyboard(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.defaultPrevented || (!managerOpen.value && !pendingId.value))
    return
  event.preventDefault()
  event.stopPropagation()
  if (pendingId.value) pendingId.value = ''
  else void closeManager()
}
const name = ref('')
const questions = ref<string[]>([''])
const templates = computed(() => [...BUILT_IN_MEMORY_TEMPLATES, ...customs.value])
const selected = computed(() => templates.value.find((item) => item.id === selectedId.value))
const pending = computed(() => templates.value.find((item) => item.id === pendingId.value))
const currentMatch = computed(() => matched())
const remaining = computed(() => MEMORY_TEMPLATE_STORAGE_LIMIT - customs.value.length)
const completedQuestions = computed(() => questions.value.filter((item) => item.trim()).length)

function matched(body = props.modelValue) {
  return matchMemoryTemplateBody(body, templates.value)
}
let emittedBody: string | undefined
function updateBody(value: string) {
  emittedBody = value
  emit('update:modelValue', value)
}
watch(
  () => props.modelValue,
  (value) => {
    // 自己的输入保留尚未结束的空格与换行；外部加入正文时更新答案快照。
    if (value === emittedBody) {
      emittedBody = undefined
      return
    }
    emittedBody = undefined
    if (!props.templateMode) return
    const result = matched(value)
    selectedId.value = result?.template.id ?? ''
    answers.value = result?.answers ?? []
    if (!result) {
      emit('mode', false)
      notice.value = '正文已更新，可以在完整正文中继续编辑。'
    }
  },
)
function syncMode() {
  const result = matched()
  selectedId.value = result?.template.id ?? ''
  answers.value = result?.answers ?? []
  emit('mode', Boolean(result))
}
watch(
  () => [props.userId, props.resetKey],
  ([userId]) => {
    emittedBody = undefined
    customs.value = readMemoryTemplates(Number(userId))
    pendingId.value = ''
    syncMode()
  },
  { immediate: true },
)

function apply(template: MemoryTemplate) {
  selectedId.value = template.id
  pendingId.value = ''
  answers.value = template.prompts.map(() => '')
  error.value = ''
  if (!props.hasTitle) emit('title', template.name)
  emit('mode', true)
  updateBody(formatMemoryTemplateBody(template, answers.value))
  notice.value = '回答和问题会保存为普通草稿正文。每道题都可以留空，照片可用下方按钮添加。'
}
function choose(template: MemoryTemplate) {
  error.value = ''
  const current = matched()
  if (current?.template.id === template.id) {
    pendingId.value = ''
    selectedId.value = template.id
    answers.value = [...current.answers]
    emit('mode', true)
  } else if (props.modelValue.trim()) pendingId.value = template.id
  else apply(template)
}
function answer(index: number, event: Event) {
  if (!(event.target instanceof HTMLTextAreaElement) || !selected.value) return
  const next = [...answers.value]
  next[index] = event.target.value
  answers.value = next
  updateBody(formatMemoryTemplateBody(selected.value, next))
}
function toggleEditor() {
  if (!props.templateMode) {
    const result = currentMatch.value
    if (!result || result.template.id !== selectedId.value) return
    answers.value = result.answers
  }
  emit('mode', !props.templateMode)
  notice.value = props.templateMode
    ? '继续填写问题时，点击当前提纲即可恢复逐题填写。'
    : '可以在正文框中自由修改问题和回答。'
}
function create() {
  try {
    customs.value = saveMemoryTemplate(props.userId, { name: name.value, prompts: questions.value })
    name.value = ''
    questions.value = ['']
    error.value = ''
    notice.value = '模板已保存在这台设备的当前账号中。'
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '模板保存失败。'
  }
}
function remove(template: MemoryTemplate) {
  try {
    customs.value = deleteMemoryTemplate(props.userId, template.id)
    if (selectedId.value === template.id) {
      selectedId.value = ''
      answers.value = []
      emit('mode', false)
    }
    if (pendingId.value === template.id) pendingId.value = ''
    error.value = ''
    notice.value = '已删除模板；已填写的草稿正文不受影响。'
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '模板删除失败。'
  }
}
</script>

<template>
  <section class="memory-template-picker" aria-label="回忆创作模板" @keydown="keyboard">
    <header class="memory-template-heading">
      <div>
        <p class="field-label">从几个小问题开始</p>
        <p class="field-hint">选旅行、聚会、生日纪念日或“那天发生了什么”提纲，也可以直接写。</p>
      </div>
      <button
        ref="managerTrigger"
        type="button"
        class="text-link"
        :aria-expanded="managerOpen"
        :aria-controls="managerId"
        :disabled="disabled"
        @click="managerOpen ? closeManager() : (managerOpen = true)"
      >
        {{ managerOpen ? '收起模板管理' : '我的模板' }}
      </button>
    </header>
    <div class="memory-template-choices" aria-label="选择一个记忆提纲">
      <button
        v-for="item in templates"
        :key="item.id"
        type="button"
        class="memory-template-chip"
        :class="{ active: selectedId === item.id }"
        :aria-pressed="selectedId === item.id"
        :disabled="disabled"
        @click="choose(item)"
      >
        {{ item.name }}
      </button>
    </div>
    <div v-if="pending" class="memory-template-confirm" role="status">
      <span>当前正文尚未更改。确认后才会替换成新的问答提纲。</span>
      <button
        type="button"
        class="button button-small"
        :disabled="disabled"
        @click="apply(pending)"
      >
        确认换成「{{ pending.name }}」
      </button>
      <button type="button" class="text-link" @click="pendingId = ''">保留原文</button>
    </div>
    <div v-if="selected && templateMode" class="memory-template-answers">
      <label
        v-for="(prompt, index) in selected.prompts"
        :key="selected.id + '-' + index"
        class="field"
      >
        <span class="field-label">{{ prompt }}</span>
        <textarea
          class="input memory-template-answer"
          :value="answers[index]"
          :disabled="disabled"
          maxlength="2000"
          :aria-label="prompt"
          placeholder="想起什么就写什么，也可以留空。"
          @input="answer(index, $event)"
        />
      </label>
      <div class="memory-template-edit">
        <p class="field-hint">问题和回答会随正文自动保存。</p>
        <button type="button" class="text-link" :disabled="disabled" @click="toggleEditor">
          自由编辑完整正文
        </button>
      </div>
    </div>
    <button
      v-else-if="selected && currentMatch?.template.id === selected.id"
      type="button"
      class="text-link memory-template-return"
      :disabled="disabled"
      @click="toggleEditor"
    >
      返回逐题填写
    </button>
    <p v-if="notice" class="field-hint" role="status">{{ notice }}</p>
    <p v-if="error" class="error-text" role="alert">{{ error }}</p>
    <section
      v-if="managerOpen"
      :id="managerId"
      class="memory-template-manager"
      aria-label="管理自定义模板"
    >
      <h3 class="field-label">保存在这台设备</h3>
      <p class="field-hint">按当前账号隔离；模板不含答案，不上传或跨设备同步。</p>
      <ul class="memory-template-list">
        <li v-for="item in customs" :key="item.id">
          <span>{{ item.name }} · {{ item.prompts.length }} 道问题</span
          ><button
            type="button"
            class="icon-button"
            :aria-label="'删除模板：' + item.name"
            @click="remove(item)"
          >
            <Trash2 :size="14" />
          </button>
        </li>
        <li v-if="!customs.length" class="field-hint">还没有自定义模板。</li>
      </ul>
      <form class="memory-template-form" @submit.stop.prevent="create">
        <label class="field"
          ><span class="field-label">模板名称</span
          ><input
            v-model="name"
            class="input"
            maxlength="32"
            required
            placeholder="例如：春日野餐"
            :disabled="disabled || remaining < 1"
        /></label>
        <label v-for="(_, index) in questions" :key="index" class="field"
          ><span class="field-label template-question-label"
            >问题 {{ index + 1
            }}<button
              v-if="questions.length > 1"
              type="button"
              class="text-link"
              :disabled="disabled"
              @click="questions = questions.filter((_, row) => row !== index)"
            >
              移除
            </button></span
          ><input
            v-model="questions[index]"
            class="input"
            maxlength="48"
            required
            placeholder="写一道想提示自己的问题"
            :disabled="disabled"
        /></label>
        <footer class="memory-template-actions">
          <span class="field-hint"
            >还能保存 {{ remaining }} 个模板，最多 {{ MEMORY_TEMPLATE_PROMPT_LIMIT }} 道问题</span
          ><button
            v-if="questions.length < MEMORY_TEMPLATE_PROMPT_LIMIT"
            type="button"
            class="button"
            :disabled="disabled"
            @click="questions = [...questions, '']"
          >
            <Plus :size="13" />添加问题</button
          ><button
            type="submit"
            class="button button-primary"
            :disabled="
              disabled || remaining < 1 || !name.trim() || completedQuestions !== questions.length
            "
          >
            保存模板
          </button>
        </footer>
      </form>
      <button type="button" class="text-link memory-manager-close" @click="closeManager">
        收起模板管理
      </button>
    </section>
  </section>
</template>

<style scoped>
.memory-template-picker {
  display: grid;
  gap: 11px;
  min-width: 0;
  padding: 13px;
  border: 1px solid var(--theme-line);
  border-radius: 15px;
  background: var(--theme-surface-soft);
}
.memory-template-picker button {
  min-width: 44px;
  min-height: 44px;
}
.memory-template-form .input {
  min-height: 44px;
}
.memory-manager-close {
  justify-self: start;
}
.memory-template-heading,
.memory-template-actions {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 9px;
  min-width: 0;
}
.memory-template-heading > div {
  flex: 1 1 180px;
  min-width: 0;
}
.memory-template-heading > button {
  flex: 0 0 auto;
  min-height: 40px;
}
.memory-template-choices {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
}
.memory-template-chip {
  min-height: 40px;
  max-width: 100%;
  padding: 7px 11px;
  border: 1px solid var(--theme-line);
  border-radius: 999px;
  background: var(--theme-surface);
  color: var(--theme-ink);
  font: inherit;
  font-size: 13px;
  overflow-wrap: anywhere;
  cursor: pointer;
}
.memory-template-chip.active {
  border-color: var(--theme-accent-line);
  background: var(--theme-accent-soft);
  color: var(--theme-accent);
}
.memory-template-chip:disabled {
  opacity: 0.58;
  cursor: not-allowed;
}
.memory-template-answers,
.memory-template-manager,
.memory-template-form {
  display: grid;
  gap: 11px;
  min-width: 0;
}
.memory-template-edit {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
}
.memory-template-return {
  justify-self: start;
  min-height: 40px;
}
.memory-template-answer {
  min-height: 74px;
  resize: vertical;
}
.memory-template-confirm {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 9px;
  font-size: 13px;
  color: var(--theme-warning);
}
.memory-template-manager {
  padding-top: 12px;
  border-top: 1px solid var(--theme-line);
}
.memory-template-list {
  display: grid;
  gap: 5px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.memory-template-list li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
  overflow-wrap: anywhere;
}
.template-question-label {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.memory-template-actions {
  align-items: center;
}
.memory-template-actions .button {
  min-height: 42px;
}
@media (max-width: 360px) {
  .memory-template-picker {
    padding: 10px;
  }
  .memory-template-heading {
    display: grid;
  }
  .memory-template-confirm {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
