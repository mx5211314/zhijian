<script setup lang="ts">
import PageHeader from '../components/PageHeader.vue'
import AppSelect from '../components/AppSelect.vue'
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { ArrowLeft, Plus, Save } from '@lucide/vue'
import { helpApi, helpCategories, type HelpInput, type ManagedHelpArticle } from '../lib/help'
import { errorMessage } from '../lib/api'
import { registerUnsavedEditor } from '../lib/unsaved-changes'
import { useConfirmationStore } from '../stores/confirmation'

const items = ref<ManagedHelpArticle[]>([]),
  selected = ref<number>()
const editing = ref(false),
  busy = ref(false),
  loading = ref(false),
  error = ref(''),
  saved = ref('')
const empty = (): HelpInput => ({
  slug: '',
  title: '',
  summary: '',
  body: '',
  kind: 'GUIDE',
  category: 'FEEDBACK',
  status: 'DRAFT',
  revision: 0,
})
const form = reactive<HelpInput>(empty())
const confirmation = useConfirmationStore(),
  baseline = ref('')
const snapshot = computed(() => JSON.stringify(form))
const dirty = computed(() => editing.value && snapshot.value !== baseline.value)
const unregister = registerUnsavedEditor({
  active: () => editing.value,
  dirty: () => dirty.value,
  busy: () => busy.value,
  snapshot: () => snapshot.value,
})
onBeforeUnmount(unregister)
async function load() {
  loading.value = true
  try {
    items.value = await helpApi.managed()
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    loading.value = false
  }
}
async function open(item?: ManagedHelpArticle) {
  if (busy.value) return
  if (
    dirty.value &&
    !(await confirmation.ask({
      title: '切换文档？',
      message: '这份文档还有未保存的内容。',
      confirmLabel: '放弃修改并切换',
      cancelLabel: '继续编辑',
      tone: 'danger',
    }))
  )
    return
  selected.value = item?.id
  Object.assign(form, item ?? empty())
  baseline.value = snapshot.value
  editing.value = true
  error.value = ''
  saved.value = ''
}
async function save() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  saved.value = ''
  try {
    const result = await helpApi.save({ ...form }, selected.value)
    selected.value = result.id
    Object.assign(form, result)
    baseline.value = snapshot.value
    saved.value =
      result.status === 'PUBLISHED'
        ? '帮助文档已发布，可在帮助中心阅读。'
        : '已保存为草稿，公开帮助中心不会展示。'
    await load()
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}
onMounted(() => void load())
</script>
<template>
  <main class="admin-help-page">
    <RouterLink to="/admin" class="text-link"><ArrowLeft :size="16" />返回站点管理</RouterLink>
    <PageHeader eyebrow="站点管理" title="帮助文档管理" description="维护公开的常见问题与操作说明。已发布文档可关联到公告。">
      <template #actions>
      <button type="button" class="button" :disabled="busy" @click="open()">
        <Plus :size="16" />新建文档
      </button>
      </template>
    </PageHeader>
    <p v-if="error" class="error-text" role="alert">{{ error }}</p>
    <p v-if="saved" class="admin-help-success" role="status">{{ saved }}</p>
    <p v-if="loading" role="status">正在读取文档…</p>
    <div class="admin-help-layout">
      <section aria-label="管理文档列表" class="admin-help-list">
        <button
          v-for="item in items"
          :key="item.id"
          type="button"
          class="paper-panel"
          :disabled="busy"
          :aria-pressed="selected === item.id"
          @click="open(item)"
        >
          <span
            >{{ item.kind === 'FAQ' ? '常见问题' : '操作说明' }} ·
            {{ item.status === 'PUBLISHED' ? '已发布' : '草稿' }}</span
          ><strong>{{ item.title }}</strong
          ><small>/help/{{ item.slug }}</small>
        </button>
      </section>
      <form
        v-if="editing"
        class="paper-panel admin-help-form"
        :aria-busy="busy"
        @submit.prevent="save"
      >
        <h2>{{ selected ? '编辑文档' : '新建文档' }}</h2>
        <fieldset :disabled="busy">
          <label
            >文档标题<input v-model="form.title" class="input" maxlength="100" required /></label
          ><label
            >文档地址<input
              v-model="form.slug"
              class="input"
              maxlength="80"
              pattern="[a-z0-9]+(-[a-z0-9]+)*"
              :readonly="!!selected"
              placeholder="例如 upload-guide，创建后固定"
              required /></label
          ><label
            >摘要<textarea v-model="form.summary" class="input" maxlength="240" rows="2" required />
          </label>
          <div class="admin-help-options">
            <label
              >文档类型<AppSelect v-model="form.kind" class="input">
                <option value="GUIDE">操作说明</option>
                <option value="FAQ">常见问题</option>
              </AppSelect></label
            ><label
              >文档分类<AppSelect v-model="form.category" class="input">
                <option v-for="(label, key) in helpCategories" :key="key" :value="key">
                  {{ label }}
                </option>
              </AppSelect></label
            >
          </div>
          <label
            >说明正文<textarea
              v-model="form.body"
              class="input"
              maxlength="20000"
              rows="12"
              placeholder="使用空行分段，内容以纯文本展示"
              required
            /></label
          ><label
            >发布状态<AppSelect v-model="form.status" class="input">
              <option value="DRAFT">草稿（仅管理员可见）</option>
              <option value="PUBLISHED">已发布（所有人可读）</option>
            </AppSelect></label
          >
          <p class="field-hint">改为草稿后，公告中的文档链接也会隐藏。文档地址保持不变。</p>
          <button class="button button-primary" type="submit">
            <Save :size="16" />{{ busy ? '正在保存…' : '保存文档' }}</button
          ><RouterLink
            v-if="selected && form.status === 'PUBLISHED'"
            :to="'/help/' + form.slug"
            class="text-link"
            >阅读已发布文档</RouterLink
          >
        </fieldset>
      </form>
      <p v-else class="paper-panel admin-help-placeholder">
        选择一篇文档进行维护，或新建一份操作说明。
      </p>
    </div>
  </main>
</template>
<style scoped>
.admin-help-page {
  max-width: 1100px;
  margin: auto;
  padding-bottom: 36px;
  overflow-wrap: anywhere;
}
.admin-help-page > header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 20px;
  margin: 24px 0;
}
.admin-help-page header p {
  font-size: 13px;
  color: var(--theme-ink);
  line-height: 1.8;
}
.admin-help-page header .button {
  flex-shrink: 0;
  min-height: 44px;
}
.admin-help-layout {
  display: grid;
  grid-template-columns: minmax(220px, 0.7fr) minmax(0, 1.3fr);
  gap: 18px;
  align-items: start;
}
.admin-help-list {
  display: grid;
  gap: 10px;
}
.admin-help-list button {
  display: grid;
  gap: 8px;
  text-align: left;
  padding: 16px;
  min-width: 0;
}
.admin-help-list button[aria-pressed='true'] {
  border-color: var(--theme-line);
  background: var(--theme-surface-soft);
}
.admin-help-list span,
.admin-help-list small {
  font-size: 12px;
  color: var(--theme-ink);
}
.admin-help-form {
  padding: 22px;
  min-width: 0;
}
.admin-help-form h2 {
  font-size: 20px;
  margin: 0 0 20px;
}
.admin-help-form fieldset {
  display: grid;
  gap: 16px;
  min-width: 0;
}
.admin-help-form label {
  display: grid;
  gap: 7px;
  font-size: 13px;
}
.admin-help-form .input {
  width: 100%;
  min-width: 0;
  min-height: 44px;
}
.admin-help-form textarea {
  resize: vertical;
}
.admin-help-options {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.admin-help-placeholder {
  padding: 25px;
  color: var(--theme-ink);
}
.admin-help-success {
  padding: 12px;
  background: var(--theme-surface-soft);
  color: var(--theme-ink);
  border-radius: 10px;
  font-size: 13px;
}
@media (max-width: 700px) {
  .admin-help-layout {
    grid-template-columns: 1fr;
  }
  .admin-help-page > header {
    flex-wrap: wrap;
  }
  .admin-help-list {
    max-height: 300px;
    overflow: auto;
  }
  .admin-help-form {
    padding: 17px;
  }
  .admin-help-options {
    grid-template-columns: 1fr;
  }
}
</style>
