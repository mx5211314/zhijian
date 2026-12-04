<script setup lang="ts">
import AppSelect from './AppSelect.vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
  ArrowLeft,
  Check,
  ClipboardList,
  Heart,
  LoaderCircle,
  Pencil,
  Plus,
  Trash2,
  UserRound,
} from '@lucide/vue'
import BaseModal from './BaseModal.vue'
import DatePicker from './DatePicker.vue'
import ChecklistMemoryModal from './ChecklistMemoryModal.vue'
import { errorMessage } from '../lib/api'
import { activityRequestKey } from '../lib/activity-time'
import {
  checklists,
  checklistAccessLost,
  checklistConflict,
  checklistDateValid,
  checklistOverdue,
  checklistToday,
  type Checklist,
  type ChecklistItem,
  type ChecklistCategory,
  type ChecklistMemoryResult,
} from '../lib/checklists'
import { fullDate } from '../lib/format'
import { useSpaceStore } from '../stores/space'
import { useConfirmationStore } from '../stores/confirmation'
import '../styles/checklists.css'
const props = defineProps<{ circleId: number; archived?: boolean }>()
const space = useSpaceStore(),
  confirmation = useConfirmationStore()
const lists = ref<Checklist[]>([]),
  nextList = ref<number>(),
  category = ref('all')
const selected = ref<number>(),
  list = ref<Checklist>(),
  items = ref<ChecklistItem[]>([]),
  nextItem = ref<number>(),
  filter = ref('all')
const loading = ref(false),
  error = ref(''),
  retryMore = ref(false),
  stale = ref(false),
  busy = ref(false)
const editor = ref<'list' | 'item'>(),
  editingList = ref<Checklist>(),
  editingItem = ref<ChecklistItem>()
const title = ref(''),
  description = ref(''),
  listCategory = ref<ChecklistCategory>('WISH'),
  note = ref(''),
  dueOn = ref(''),
  formError = ref('')
const memoryItem = ref<ChecklistItem>()
const canWrite = computed(() => !props.archived && !stale.value && !busy.value && !loading.value)
let generation = 0,
  serial = 0,
  controller: AbortController | undefined,
  requestKey = ''
watch(
  [title, description, listCategory, note, dueOn],
  () => {
    requestKey = activityRequestKey()
  },
  { flush: 'sync' },
)
function clearPrivate() {
  lists.value = []
  list.value = undefined
  items.value = []
  nextItem.value = nextList.value = undefined
  memoryItem.value = undefined
  editor.value = undefined
  stale.value = true
}
async function load(more = false) {
  const current = ++serial,
    circleId = props.circleId,
    listId = selected.value
  controller?.abort()
  const signal = (controller = new AbortController()).signal
  loading.value = true
  error.value = ''
  retryMore.value = more
  try {
    if (listId) {
      const result = await checklists.detail(
        circleId,
        listId,
        filter.value,
        more ? nextItem.value : undefined,
        signal,
      )
      if (current !== serial) return
      list.value = result.list
      items.value = more
        ? [...new Map([...items.value, ...result.items].map((item) => [item.id, item])).values()]
        : result.items
      nextItem.value = result.nextCursor ?? undefined
    } else {
      const result = await checklists.lists(
        circleId,
        category.value,
        more ? nextList.value : undefined,
        signal,
      )
      if (current !== serial) return
      lists.value = more
        ? [...new Map([...lists.value, ...result.items].map((item) => [item.id, item])).values()]
        : result.items
      nextList.value = result.nextCursor ?? undefined
    }
    stale.value = false
    retryMore.value = false
  } catch (cause) {
    if (current !== serial || signal.aborted) return
    error.value = errorMessage(cause)
    stale.value = true
    if (checklistAccessLost(cause)) clearPrivate()
  } finally {
    if (current === serial) loading.value = false
  }
}
watch(
  () => props.circleId,
  () => {
    generation++
    serial++
    controller?.abort()
    clearPrivate()
    selected.value = undefined
    busy.value = false
    void load()
  },
  { immediate: true },
)
watch(category, () => {
  lists.value = []
  nextList.value = undefined
  void load()
})
watch(filter, () => {
  if (selected.value) {
    items.value = []
    nextItem.value = undefined
    stale.value = true
    void load()
  }
})
onBeforeUnmount(() => {
  generation++
  serial++
  controller?.abort()
})
function openList(item: Checklist) {
  if (busy.value) return
  generation++
  selected.value = item.id
  list.value = undefined
  items.value = []
  nextItem.value = undefined
  filter.value = 'all'
  stale.value = true
  void load()
}
function back() {
  if (busy.value) return
  generation++
  selected.value = undefined
  list.value = undefined
  items.value = []
  nextItem.value = undefined
  void load()
}
function editList(item?: Checklist) {
  editingList.value = item
  editingItem.value = undefined
  title.value = item?.title ?? ''
  description.value = item?.description ?? ''
  listCategory.value = item?.category ?? (category.value === 'PREPARATION' ? 'PREPARATION' : 'WISH')
  formError.value = ''
  requestKey = activityRequestKey()
  editor.value = 'list'
}
function editItem(item?: ChecklistItem) {
  editingItem.value = item
  editingList.value = undefined
  title.value = item?.title ?? ''
  note.value = item?.note ?? ''
  dueOn.value = item?.dueOn ?? ''
  formError.value = ''
  requestKey = activityRequestKey()
  editor.value = 'item'
}
async function save() {
  if (busy.value || props.archived || !editor.value || stale.value) return
  if (!title.value.trim() || (editor.value === 'item' && !checklistDateValid(dueOn.value))) {
    formError.value = '请填写名称，并选择有效的截止日期。'
    return
  }
  const current = generation
  busy.value = true
  formError.value = ''
  try {
    if (editor.value === 'list') {
      const data = {
        title: title.value.trim(),
        description: description.value.trim(),
        category: listCategory.value,
      }
      const result = editingList.value
        ? await checklists.edit(props.circleId, editingList.value.id, {
            ...data,
            revision: editingList.value.revision,
          })
        : await checklists.create(props.circleId, { ...data, requestKey })
      if (current !== generation) return
      editor.value = undefined
      selected.value = result.id
      filter.value = 'all'
      items.value = []
      list.value = result
      space.message(editingList.value ? '清单已更新' : '共同清单已留下')
      await load()
    } else {
      if (!selected.value) return
      const data = {
        title: title.value.trim(),
        note: note.value.trim(),
        dueOn: dueOn.value || null,
      }
      if (editingItem.value)
        await checklists.editItem(props.circleId, selected.value, editingItem.value.id, {
          ...data,
          revision: editingItem.value.revision,
        })
      else await checklists.add(props.circleId, selected.value, { ...data, requestKey })
      if (current !== generation) return
      editor.value = undefined
      space.message(editingItem.value ? '事项已更新' : '事项已添加')
      await load()
    }
  } catch (cause) {
    if (current !== generation) return
    formError.value = errorMessage(cause)
    if (checklistAccessLost(cause)) {
      clearPrivate()
      error.value = formError.value
    } else if (checklistConflict(cause)) {
      stale.value = true
      error.value = '清单已更新，请关闭编辑窗口并刷新后再操作。'
    }
  } finally {
    if (current === generation) busy.value = false
  }
}
async function action(run: () => Promise<unknown>, message: string) {
  if (!canWrite.value) return
  const current = generation
  busy.value = true
  error.value = ''
  try {
    await run()
    if (current !== generation) return
    space.message(message)
    await load()
  } catch (cause) {
    if (current !== generation) return
    error.value = errorMessage(cause)
    if (checklistAccessLost(cause)) clearPrivate()
    else if (checklistConflict(cause)) stale.value = true
  } finally {
    if (current === generation) busy.value = false
  }
}
async function remove(item?: ChecklistItem) {
  if (!list.value || !canWrite.value) return
  const current = generation,
    target = list.value
  if (
    !(await confirmation.ask({
      title: item ? '移除这件事？' : '移除这份清单？',
      message: item
        ? '事项将从清单中移除，已经发布的共同回忆仍会保留。'
        : '清单和其中的事项将不再显示，已经发布的共同回忆仍会保留。',
      confirmLabel: '确认移除',
      tone: 'danger',
    }))
  )
    return
  if (current !== generation) return
  await action(
    async () => {
      if (item) await checklists.removeItem(props.circleId, target.id, item.id, item.revision)
      else {
        await checklists.remove(props.circleId, target.id, target.revision)
        if (current === generation) {
          selected.value = undefined
          list.value = undefined
          items.value = []
        }
      }
    },
    item ? '事项已移除' : '清单已移除',
  )
}
function savedMemory(result: ChecklistMemoryResult) {
  memoryItem.value = undefined
  items.value = items.value.map((item) => (item.id === result.item.id ? result.item : item))
  space.refreshKey++
  space.message('已为这件完成的事写下共同回忆；事项仍保留在清单中')
  void load()
}
function memoryUnavailable() {
  clearPrivate()
  error.value = '这份清单已不可用，请刷新圈子。'
}
function toggleCompletion(item: ChecklistItem) {
  void action(
    () => checklists.complete(props.circleId, item.listId, item, item.status !== 'DONE'),
    item.status === 'DONE' ? '事项已恢复待办' : '事项已标记完成',
  )
}
function memoryConflict() {
  stale.value = true
  error.value = '事项已更新，关闭留念窗口后刷新即可查看。'
}
function refreshEditor() {
  editor.value = undefined
  void load()
}
function closeMemory() {
  memoryItem.value = undefined
  if (stale.value) void load()
}
</script>
<template>
  <section class="circle-checklists" aria-label="圈子共同清单">
    <div v-if="!selected" class="checklist-intro">
      <div class="checklist-intro-icon"><ClipboardList :size="25" /></div>
      <div>
        <p class="checklist-eyebrow">把「下次一起」留在这里</p>
        <h2 class="feature-title">我们想做的事</h2>
        <p>想去的地方、要带的行李，慢慢一起完成。</p>
      </div>
      <button
        v-if="!archived"
        class="button button-primary"
        type="button"
        :disabled="!canWrite"
        @click="editList()"
      >
        <Plus :size="15" />新建清单
      </button>
    </div>
    <div v-else class="checklist-detail-heading">
      <button class="text-link checklist-back" type="button" :disabled="busy" @click="back">
        <ArrowLeft :size="15" />所有清单</button
      ><template v-if="list"
        ><div class="checklist-title-row">
          <div>
            <span class="memory-tag">{{ list.category === 'WISH' ? '心愿清单' : '准备清单' }}</span>
            <h2 class="feature-title">{{ list.title }}</h2>
          </div>
          <div v-if="list.canManage && !archived" class="flex gap-1">
            <button
              class="icon-button"
              type="button"
              aria-label="编辑清单"
              :disabled="!canWrite"
              @click="editList(list)"
            >
              <Pencil :size="16" /></button
            ><button
              class="icon-button"
              type="button"
              aria-label="移除清单"
              :disabled="!canWrite"
              @click="remove()"
            >
              <Trash2 :size="16" />
            </button>
          </div>
        </div>
        <p v-if="list.description" class="checklist-description">{{ list.description }}</p>
        <div v-if="list.totalCount > 0" class="checklist-progress-row">
          <progress
            :value="list.completedCount"
            :max="list.totalCount || 1"
            aria-label="清单完成进度"
          /><span>{{ list.completedCount }} / {{ list.totalCount }} 件已完成</span>
        </div></template
      >
    </div>
    <div v-if="!selected" class="checklist-filter" aria-label="清单类型">
      <button
        v-for="option in [
          { value: 'all', label: '所有清单' },
          { value: 'WISH', label: '心愿清单' },
          { value: 'PREPARATION', label: '准备清单' },
        ]"
        :key="option.value"
        class="button button-small"
        type="button"
        :aria-pressed="category === option.value"
        :disabled="busy"
        @click="category = option.value"
      >
        {{ option.label }}
      </button>
    </div>
    <div v-else-if="list && list.totalCount > 0" class="checklist-toolbar">
      <div class="checklist-filter" aria-label="事项状态">
        <button
          v-for="option in [
            { value: 'all', label: '全部' },
            { value: 'open', label: '待办' },
            { value: 'done', label: '已完成' },
          ]"
          :key="option.value"
          class="button button-small"
          type="button"
          :aria-pressed="filter === option.value"
          :disabled="busy"
          @click="filter = option.value"
        >
          {{ option.label }}
        </button>
      </div>
      <button
        v-if="list.canWrite && !archived"
        class="button button-primary button-small"
        type="button"
        :disabled="!canWrite"
        @click="editItem()"
      >
        <Plus :size="15" />添加事项
      </button>
    </div>
    <p v-if="archived" class="field-hint mb-4">圈子已归档，清单和完成的回忆仍可查看。</p>
    <div v-if="error" class="checklist-error" role="alert">
      <p>{{ error }}</p>
      <button class="button" type="button" :disabled="loading || busy" @click="load(retryMore)">
        重新加载清单
      </button>
    </div>
    <p :aria-busy="loading" v-if="loading" class="loading" role="status">
      <LoaderCircle class="spinner" :size="18" />正在翻看清单…
    </p>
    <div v-if="!selected" class="checklist-grid">
      <button
        v-for="entry in lists"
        :key="entry.id"
        class="paper-panel checklist-card"
        type="button"
        :disabled="busy"
        @click="openList(entry)"
      >
        <span class="checklist-card-type"
          ><Heart v-if="entry.category === 'WISH'" :size="18" /><ClipboardList
            v-else
            :size="18"
          />{{ entry.category === 'WISH' ? '心愿清单' : '准备清单' }}</span
        >
        <h3>{{ entry.title }}</h3>
        <p>
          {{
            entry.description ||
            (entry.category === 'WISH'
              ? '把想一起做的事，一件件记下来。'
              : '提前准备好，见面就能更从容。')
          }}
        </p>
        <span class="checklist-card-footer"
          ><span>{{ entry.totalCount ? entry.completedCount + ' / ' + entry.totalCount + ' 件已完成' : '还没有事项' }}</span
          ><span aria-hidden="true">去看看 →</span></span
        >
      </button>
    </div>
    <ol v-else-if="list" class="checklist-items">
      <li
        v-for="item in items"
        :key="item.id"
        class="paper-panel checklist-item"
        :class="{ 'checklist-item-done': item.status === 'DONE' }"
        :data-checklist-item="item.id"
      >
        <div class="checklist-item-main">
          <button
            v-if="item.canComplete || item.canReopen"
            type="button"
            class="checklist-state-control"
            :class="{ 'checklist-item-done': item.status === 'DONE' }"
            :aria-label="item.status === 'DONE' ? '恢复待办' : '标记完成'"
            :aria-pressed="item.status === 'DONE'"
            :disabled="!canWrite"
            @click="toggleCompletion(item)"
          >
            <span class="checklist-state-icon" aria-hidden="true"
              ><Check v-if="item.status === 'DONE'" :size="18" /><span v-else
            /></span>
          </button><span v-else class="checklist-state-icon" aria-hidden="true"
            ><Check v-if="item.status === 'DONE'" :size="18" /><span v-else
          /></span>
          <div class="checklist-item-content">
            <h3>{{ item.title }}</h3>
            <p v-if="item.note" class="checklist-note">{{ item.note }}</p>
            <div class="checklist-meta">
              <span :class="{ 'checklist-done-label': item.status === 'DONE' }">{{
                item.status === 'DONE' ? '已完成' : '待办'
              }}</span
              ><span
                ><UserRound :size="12" />{{
                  item.assignedToMe
                    ? '我来负责'
                    : item.assignee
                      ? item.assignee.displayName + ' 负责'
                      : item.claimed
                        ? '已有成员负责'
                        : '还没人认领'
                }}</span
              ><span v-if="item.dueOn" :class="{ 'checklist-overdue': checklistOverdue(item) }"
                >{{ fullDate(item.dueOn) }}截止{{ checklistOverdue(item) ? ' · 已逾期' : '' }}</span
              >
            </div>
          </div>
          <div v-if="item.canEdit && !archived" class="flex gap-1">
            <button
              type="button"
              class="icon-button"
              :aria-label="'编辑事项：' + item.title"
              :disabled="!canWrite"
              @click="editItem(item)"
            >
              <Pencil :size="14" /></button
            ><button
              type="button"
              class="icon-button"
              :aria-label="'移除事项：' + item.title"
              :disabled="!canWrite"
              @click="remove(item)"
            >
              <Trash2 :size="14" />
            </button>
          </div>
        </div>
        <div class="checklist-item-actions">
          <template v-if="!archived"
            ><button
              v-if="item.canClaim"
              type="button"
              class="button button-small"
              :disabled="!canWrite"
              @click="
                action(
                  () => checklists.claim(circleId, item.listId, item, true),
                  '这件事由你负责了',
                )
              "
            >
              我来认领</button
            ><button
              v-if="item.canRelease"
              type="button"
              class="button button-small"
              :disabled="!canWrite"
              @click="
                action(() => checklists.claim(circleId, item.listId, item, false), '认领已释放')
              "
            >
              释放认领</button
            ><button
              v-if="item.canWriteMemory"
              type="button"
              class="button button-primary button-small"
              :disabled="!canWrite"
              @click="memoryItem = item"
            >
              <Heart :size="14" />为已完成事项写下共同回忆
            </button></template
          ><button
            v-if="item.memoryPostId"
            type="button"
            class="text-link"
            @click="space.postId = item.memoryPostId"
          >
            查看共同回忆 →
          </button>
        </div>
      </li>
    </ol>
    <div
      v-if="!loading && !error && (selected ? list && !items.length : !lists.length)"
      class="checklist-empty"
    >
      <Heart :size="28" />
      <h3>
        {{
          selected
            ? !list?.totalCount
              ? '还没有事项'
              : filter === 'done'
              ? '完成的事，会慢慢多起来'
              : filter === 'open'
                ? '暂时没有待办事项'
                : '第一件事，从这里开始'
            : category === 'PREPARATION'
              ? '下一次出发，先一起准备'
              : '那些说过的「下次一起」'
        }}
      </h3>
      <p>
        {{
          selected
            ? '把想做的事或需要准备的东西，加进这份清单。'
            : '想去的地方、想吃的店、想一起完成的事，都值得留下。'
        }}
      </p>
      <button v-if="canWrite && (!selected || !list?.totalCount || filter === 'all')" type="button" class="button button-primary mt-3" @click="selected ? editItem() : editList()">
        <Plus :size="15" />{{ selected ? list?.totalCount ? '添加事项' : '添加第一项' : '创建清单' }}
      </button>
    </div>
    <button
      v-if="selected ? nextItem : nextList"
      type="button"
      class="button mt-4"
      :disabled="loading || busy"
      @click="load(true)"
    >
      {{ selected ? '查看更多事项' : '查看更多清单' }}
    </button>
  </section>
  <BaseModal
    :open="!!editor"
    :title="
      editor === 'list'
        ? editingList
          ? '编辑共同清单'
          : '新建共同清单'
        : editingItem
          ? '编辑清单事项'
          : '添加清单事项'
    "
    :busy="busy"
    @close="editor = undefined"
    ><form :aria-busy="busy" class="space-y-4" @submit.prevent="save">
      <fieldset class="space-y-4" :disabled="busy || stale">
        <template v-if="editor === 'list'"
          ><label class="field"
            ><span class="field-label">清单类型</span
            ><AppSelect v-model="listCategory" class="input">
              <option value="WISH">心愿清单 · 想一起做的事</option>
              <option value="PREPARATION">准备清单 · 出发前一起准备</option>
            </AppSelect></label
          ></template
        ><label class="field"
          ><span class="field-label">{{ editor === 'list' ? '清单名称' : '事项名称' }}</span
          ><input
            v-model="title"
            class="input"
            :maxlength="editor === 'list' ? 80 : 100"
            :placeholder="editor === 'list' ? '比如：今年想一起去的地方' : '比如：去海边看一次日出'"
            required /></label
        ><label v-if="editor === 'list'" class="field"
          ><span class="field-label">清单说明（选填）</span
          ><textarea v-model="description" class="input" rows="3" maxlength="1000" /></label
        ><template v-else
          ><label class="field"
            ><span class="field-label">事项备注（选填）</span
            ><textarea v-model="note" class="input" rows="3" maxlength="2000" /></label
          ><button v-if="!dueOn" type="button" class="button" @click="dueOn = checklistToday()">
            设置截止日期（选填）</button
          ><DatePicker
            v-if="dueOn"
            v-model="dueOn"
            label="截止日期（选填）"
            min="2000-01-01"
            max="2100-12-31"
            :disabled="busy || stale"
          /><button v-if="dueOn" type="button" class="text-link" @click="dueOn = ''">
            清除截止日期
          </button>
          <p class="field-hint">
            截止日按北京时间计算。成员可以主动认领，再一起勾掉完成的事。
          </p></template
        >
        <div class="flex justify-end gap-2">
          <button type="button" class="button" @click="editor = undefined">取消</button
          ><button class="button button-primary" type="submit">
            <LoaderCircle v-if="busy" :size="14" class="spinner" />{{
              editingList || editingItem ? '保存修改' : editor === 'list' ? '创建清单' : '添加事项'
            }}
          </button>
        </div>
      </fieldset>
      <p v-if="formError" class="error-text" role="alert">{{ formError }}</p>
      <button v-if="stale" class="button" type="button" @click="refreshEditor">关闭并刷新</button>
    </form></BaseModal
  >
  <ChecklistMemoryModal
    :circle-id="circleId"
    :item="memoryItem"
    @close="closeMemory"
    @saved="savedMemory"
    @unavailable="memoryUnavailable"
    @conflict="memoryConflict"
  />
</template>
