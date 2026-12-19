<script setup lang="ts">
import { computed, nextTick, watch, type Component } from 'vue'
import { RouterLink, type RouteLocationRaw } from 'vue-router'
import {
  ArrowUpRight,
  BookHeart,
  CalendarHeart,
  ChartNoAxesColumn,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ClipboardList,
  FolderOpen,
  Footprints,
  Heart,
  Hourglass,
  LayoutGrid,
  Package,
  Puzzle,
  Repeat2,
  ScrollText,
  Wallet,
} from '@lucide/vue'
import { useDetailsMenu } from '../composables/use-details-menu'

const props = defineProps<{ circleId: number; modelValue: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const menu = useDetailsMenu()
type Tool = { label: string; description: string; icon: Component } & (
  { tab: string; to?: never } | { to: RouteLocationRaw; tab?: never }
)
const groups = computed<{ label: string; items: Tool[] }[]>(() => [
  {
    label: '回忆与陪伴',
    items: [
      { tab: 'memories', label: '共同回忆', description: '把不同视角写在一起', icon: BookHeart },
      {
        to: '/circles/' + props.circleId + '/habits',
        label: '共同习惯',
        description: '陪彼此坚持一件小事',
        icon: Repeat2,
      },
      {
        to: { path: '/capsules', query: { circle: String(props.circleId) } },
        label: '时间胶囊',
        description: '留给未来的一封信',
        icon: Hourglass,
      },
      {
        to: '/circles/' + props.circleId + '/memory-calls',
        label: '回忆征集',
        description: '围绕一个主题收集故事',
        icon: ScrollText,
      },
      {
        to: '/circles/' + props.circleId + '/memory-games',
        label: '回忆小游戏',
        description: '一起玩，也一起回想',
        icon: Puzzle,
      },
      { tab: 'mood-journals', label: '心情手记', description: '留一笔今天的心情', icon: Heart },
    ],
  },
  {
    label: '一起办事',
    items: [
      {
        tab: 'checklists',
        label: '共同清单',
        description: '一起列计划、记待办',
        icon: ClipboardList,
      },
      { tab: 'ledgers', label: '账本', description: '共同开销记清楚', icon: Wallet },
      {
        tab: 'polls',
        label: '圈内投票',
        description: '一起商量、做个决定',
        icon: ChartNoAxesColumn,
      },
      { tab: 'anniversaries', label: '纪念日', description: '记住特别的日子', icon: CalendarHeart },
    ],
  },
  {
    label: '资料与足迹',
    items: [
      { tab: 'footprints', label: '足迹地图', description: '看看一起走过的地方', icon: Footprints },
      { tab: 'files', label: '文件资料', description: '收好圈内共享的文件', icon: FolderOpen },
      { tab: 'items', label: '共享物品', description: '登记物品、记录借还', icon: Package },
    ],
  },
])
const currentLabel = computed(
  () =>
    groups.value.flatMap((group) => group.items).find((item) => item.tab === props.modelValue)
      ?.label,
)
watch(
  () => props.circleId,
  () => menu.close(),
)
async function select(item: Tool) {
  if (!item.tab) return
  const summary = menu.menu.value?.querySelector<HTMLElement>('summary')
  const top = summary?.getBoundingClientRect().top ?? 0
  const headerBottom = document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0
  emit('update:modelValue', item.tab)
  // 收起长面板后，仅在入口已滚出可操作区域时带回入口。
  if (summary && top < Math.max(0, headerBottom)) {
    await nextTick()
    summary.scrollIntoView({ block: 'center', behavior: 'instant' })
  }
}
function closePanel() {
  menu.close(true)
  menu.menu.value
    ?.querySelector('summary')
    ?.scrollIntoView({ block: 'center', behavior: 'instant' })
}
</script>

<template>
  <details
    :ref="menu.bind"
    class="circle-tools-menu"
    @keydown="menu.onKeydown"
    @click="menu.onClick"
  >
    <summary>
      <LayoutGrid :size="18" aria-hidden="true" />
      <span class="circle-tools-title">圈子工具</span>
      <span v-if="currentLabel" class="circle-tool-current">{{ currentLabel }}</span>
      <span class="circle-tools-state" aria-hidden="true"
        ><span class="circle-tools-expand">展开</span
        ><span class="circle-tools-collapse">收起</span></span
      >
      <ChevronDown class="circle-tools-chevron" :size="16" aria-hidden="true" />
    </summary>
    <div class="circle-tool-groups" role="region" aria-label="圈子工具列表">
      <section v-for="group in groups" :key="group.label" :aria-label="group.label">
        <h2 class="circle-tool-group-title">{{ group.label }}</h2>
        <div class="circle-tool-entries">
          <component
            :is="item.to ? RouterLink : 'button'"
            v-for="item in group.items"
            :key="item.label"
            v-bind="
              item.to
                ? { to: item.to }
                : { type: 'button', 'aria-pressed': modelValue === item.tab }
            "
            class="circle-tool-entry"
            :class="{ selected: modelValue === item.tab }"
            :aria-describedby="'circle-tool-description-' + circleId + '-' + item.label"
            @click="select(item)"
          >
            <span class="circle-tool-icon" aria-hidden="true"
              ><component :is="item.icon" :size="19"
            /></span>
            <span class="circle-tool-copy"
              ><span class="circle-tool-name">{{ item.label }}</span
              ><span
                :id="'circle-tool-description-' + circleId + '-' + item.label"
                class="circle-tool-description"
                aria-hidden="true"
                >{{ item.description }}</span
              ></span
            >
            <Check
              v-if="modelValue === item.tab"
              class="circle-tool-indicator"
              :size="16"
              aria-hidden="true"
            />
            <ArrowUpRight
              v-else-if="item.to"
              class="circle-tool-indicator"
              :size="16"
              aria-hidden="true"
            />
            <ChevronRight v-else class="circle-tool-indicator" :size="16" aria-hidden="true" />
          </component>
        </div>
      </section>
    </div>
    <button type="button" class="circle-tools-close" @click="closePanel">
      <ChevronUp :size="16" aria-hidden="true" />收起工具
    </button>
  </details>
</template>

<style scoped>
#app .circle-tools-menu {
  flex: 0 1 auto;
  min-width: 0;
  max-width: 100%;
  margin-left: auto;
  border: 1px solid var(--theme-line);
  border-radius: 12px;
  background: var(--theme-surface);
}
#app .circle-tools-menu > summary {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 8px;
  min-height: 44px;
  padding: 10px 14px;
  border: 0;
  border-radius: 11px;
  background: var(--theme-surface-soft);
  color: var(--theme-ink);
  font-size: var(--ui-control-size);
  line-height: 1.5;
  list-style: none;
  cursor: pointer;
}
.circle-tools-title {
  flex-shrink: 0;
  font-weight: 600;
}
#app .circle-tools-menu > summary::after {
  content: none;
}
.circle-tools-menu > summary::-webkit-details-marker {
  display: none;
}
.circle-tools-menu > summary > svg {
  flex-shrink: 0;
}
.circle-tools-state {
  margin-left: auto;
  color: var(--theme-muted);
  font-size: var(--ui-hint-size);
}
.circle-tools-collapse {
  display: none;
}
.circle-tools-menu[open] .circle-tools-expand {
  display: none;
}
.circle-tools-menu[open] .circle-tools-collapse {
  display: inline;
}
.circle-tools-menu[open] .circle-tools-chevron {
  transform: rotate(180deg);
}
#app .circle-tools-menu[open] {
  flex-basis: 100%;
  width: 100%;
  margin: 0;
  border-color: var(--theme-line);
  box-shadow: 0 5px 16px rgb(174 55 43 / 4%);
}
#app .circle-tools-menu[open] > summary {
  border-radius: 11px 11px 0 0;
  background: var(--theme-surface-soft);
}
#app .circle-tool-current {
  min-width: 0;
  padding: 2px 7px;
  border-radius: 5px;
  background: var(--theme-accent-soft);
  color: var(--theme-accent);
  font-size: var(--ui-hint-size);
  font-weight: 600;
  overflow-wrap: anywhere;
}
#app .circle-tool-groups {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 20px;
  padding: 18px;
  border-top: 1px solid var(--theme-line);
}
.circle-tool-groups > section {
  min-width: 0;
}
.circle-tool-group-title {
  margin: 0 0 10px;
  color: var(--theme-ink);
  font-size: var(--ui-control-size);
  line-height: 1.5;
  font-weight: 650;
}
.circle-tool-entries {
  display: grid;
  gap: 8px;
}
#app .circle-tool-entry {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  min-height: 68px;
  width: 100%;
  padding: 11px 12px;
  border: 1px solid var(--theme-line);
  border-radius: 8px;
  background: var(--theme-surface);
  color: var(--theme-ink);
  font-family: var(--font-sans);
  line-height: 1.5;
  text-align: left;
  cursor: pointer;
  text-decoration: none;
}
#app .circle-tool-entry:hover {
  background: var(--theme-surface-soft);
  border-color: var(--theme-line);
}
#app .circle-tool-entry:active {
  background: var(--theme-accent-soft);
}
#app .circle-tool-entry.selected {
  border-color: var(--theme-accent-line);
  background: var(--theme-accent-soft);
}
#app .circle-tool-entry:focus-visible,
#app .circle-tools-menu > summary:focus-visible {
  outline: 2px solid var(--theme-focus);
  outline-offset: 3px;
}
.circle-tool-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 32px;
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background: var(--theme-surface-soft);
  color: var(--theme-ink);
}
.circle-tool-copy {
  display: grid;
  gap: 2px;
  min-width: 0;
  flex: 1;
}
.circle-tool-name {
  font-size: var(--ui-control-size);
  font-weight: 600;
  overflow-wrap: anywhere;
}
.circle-tool-description {
  color: var(--theme-muted);
  font-size: var(--ui-hint-size);
  overflow-wrap: anywhere;
}
.circle-tool-indicator {
  flex: 0 0 auto;
  color: var(--theme-muted);
}
#app .circle-tools-close {
  display: none;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 44px;
  width: 100%;
  padding: 10px 14px;
  border: 0;
  border-top: 1px solid var(--theme-line);
  border-radius: 0 0 11px 11px;
  background: var(--theme-surface-soft);
  color: var(--theme-ink);
  font-size: var(--ui-control-size);
  cursor: pointer;
}
@media (max-width: 767px) {
  #app .circle-tools-menu > summary {
    gap: 6px;
    padding-inline: 10px;
  }
  #app .circle-tool-groups {
    grid-template-columns: minmax(0, 1fr);
    gap: 18px;
    padding: 14px;
  }
  .circle-tool-entries {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  #app .circle-tool-entry {
    position: relative;
    align-items: flex-start;
    flex-direction: column;
    gap: 8px;
    min-height: 112px;
    padding: 11px 10px;
  }
  .circle-tool-indicator {
    position: absolute;
    top: 14px;
    right: 10px;
  }
  #app .circle-tools-close {
    display: flex;
  }
}
@media (max-width: 359px) {
  .circle-tools-state {
    display: none;
  }
  .circle-tools-chevron {
    margin-left: auto;
  }
}
:root[data-accessibility-large-text] #app .circle-tool-entries {
  grid-template-columns: minmax(0, 1fr);
}
:root[data-accessibility-large-text] #app .circle-tools-menu > summary {
  flex-wrap: wrap;
}
:root[data-accessibility-large-text] #app .circle-tools-close {
  display: flex;
}
:root[data-accessibility-high-contrast] #app .circle-tools-menu,
:root[data-accessibility-high-contrast] #app .circle-tool-entry {
  border-color: var(--theme-line);
}
:root[data-accessibility-high-contrast]
  #app
  :is(.circle-tool-description, .circle-tool-group-title, .circle-tools-state) {
  color: var(--theme-ink);
}
@media (forced-colors: active) {
  #app .circle-tools-menu,
  #app .circle-tool-entry {
    border-color: CanvasText;
  }
  #app .circle-tool-entry.selected {
    outline: 2px solid Highlight;
    outline-offset: -3px;
  }
  #app .circle-tool-entry:focus-visible,
  #app .circle-tools-menu > summary:focus-visible {
    outline-color: Highlight;
  }
}
</style>
