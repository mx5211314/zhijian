<script setup lang="ts">
import { nextTick, ref, useId, type Component } from 'vue'
import { ChevronDown, ChevronUp } from '@lucide/vue'

defineProps<{ title: string; description: string; icon: Component; collapseLabel: string }>()
const panelId = useId()
const expanded = ref(false)
const details = ref<HTMLDetailsElement>()

async function collapse(returnFocus = true) {
  if (!details.value) return
  details.value.open = false
  expanded.value = false
  if (!returnFocus) return
  await nextTick()
  const summary = details.value?.querySelector('summary')
  summary?.focus({ preventScroll: true })
  const box = summary?.getBoundingClientRect()
  const headerBottom = document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0
  const navigationTop = document.querySelector('.mobile-nav')?.getBoundingClientRect().top
  if (box && (box.top < Math.max(0, headerBottom) || box.bottom > (navigationTop || innerHeight)))
    summary?.scrollIntoView({ block: 'center', behavior: 'instant' })
}
function keyboard(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !details.value?.open || event.defaultPrevented) return
  event.preventDefault()
  event.stopPropagation()
  void collapse()
}
function navigate(event: MouseEvent) {
  if (event.target instanceof Element && event.target.closest('a[href]')) void collapse(false)
}
</script>

<template>
  <details
    ref="details"
    class="tool-disclosure"
    @toggle="expanded = ($event.target as HTMLDetailsElement).open"
    @keydown="keyboard"
  >
    <summary :aria-controls="panelId" :aria-expanded="expanded">
      <component :is="icon" :size="19" class="tool-disclosure-icon" aria-hidden="true" />
      <span class="tool-disclosure-copy"
        ><strong>{{ title }}</strong
        ><small :id="panelId + '-description'">{{ description }}</small></span
      >
      <span class="tool-disclosure-state" aria-hidden="true"
        >{{ expanded ? '收起' : '展开' }}<ChevronDown :size="16"
      /></span>
    </summary>
    <div :id="panelId" class="tool-disclosure-body" @click="navigate">
      <slot />
      <div class="tool-disclosure-footer">
        <button type="button" class="button" @click="collapse()">
          <ChevronUp :size="16" aria-hidden="true" />{{ collapseLabel }}
        </button>
      </div>
    </div>
  </details>
</template>

<style scoped>
#app .tool-disclosure {
  min-width: 0;
  max-width: 100%;
  margin-top: 20px;
  padding: 0;
  border: 0;
  border-top: 1px solid var(--theme-line);
  border-bottom: 1px solid var(--theme-line);
  border-radius: 0;
  background: transparent;
}
#app .tool-disclosure > summary {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 54px;
  padding: 12px 0;
  list-style: none;
  cursor: pointer;
  color: var(--theme-ink);
  border-radius: 0;
}
.tool-disclosure > summary::-webkit-details-marker {
  display: none;
}
#app .tool-disclosure > summary::after {
  content: none;
}
.tool-disclosure-icon {
  flex-shrink: 0;
}
.tool-disclosure-copy {
  flex: 1;
  min-width: 0;
}
.tool-disclosure-copy strong {
  display: block;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.5;
}
.tool-disclosure-copy small {
  display: block;
  margin-top: 3px;
  font-size: 12px;
  color: var(--visual-muted);
  line-height: 1.6;
  overflow-wrap: anywhere;
}
.tool-disclosure-state {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
  font-size: 12px;
}
.tool-disclosure[open] > summary {
  border-bottom: 1px solid var(--visual-line);
  border-radius: 0;
  background: transparent;
}
.tool-disclosure[open] .tool-disclosure-state svg {
  transform: rotate(180deg);
}
.tool-disclosure > summary:hover {
  background: transparent;
}
.tool-disclosure-body {
  min-width: 0;
  padding: 16px 0;
}
#app .tool-disclosure :deep(.home-personalization) {
  margin: 0 !important;
  padding: 0;
  border: 0;
  background: transparent;
  box-shadow: none;
}
#app .tool-disclosure :deep(.tool-disclosure-links) {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin: 0;
  padding: 0;
  border: 0;
}
#app .tool-disclosure :deep(.tool-disclosure-links > a) {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
  min-height: 66px;
  margin: 0;
  padding: 12px;
  border: 1px solid var(--theme-line);
  border-radius: 8px;
  background: var(--theme-surface);
  box-shadow: none;
  color: var(--theme-ink);
  text-decoration: none;
}
#app .tool-disclosure :deep(.tool-disclosure-links > a:hover) {
  border-color: var(--theme-line-strong);
  background: var(--theme-accent-soft);
  transform: none;
}
.tool-disclosure :deep(.tool-disclosure-links > a > span) {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.tool-disclosure :deep(.tool-disclosure-links > a > svg) {
  flex-shrink: 0;
  color: var(--theme-muted);
}
.tool-disclosure :deep(.tool-disclosure-links strong) {
  display: block;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.5;
}
.tool-disclosure :deep(.tool-disclosure-links small) {
  display: block;
  margin-top: 4px;
  color: var(--visual-muted);
  font-size: 12px;
  line-height: 1.6;
}
.tool-disclosure-footer {
  display: flex;
  justify-content: flex-end;
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid var(--visual-line);
}
.tool-disclosure :deep(.tool-group-title) {
  margin: 16px 0 10px;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.5;
  color: var(--theme-ink);
}
.tool-disclosure :deep(.tool-group-title:first-child) {
  margin-top: 0;
}
.tool-disclosure-footer > .button {
  min-height: 44px;
  white-space: normal;
  text-align: left;
}
.tool-disclosure > summary:focus-visible,
.tool-disclosure :deep(a:focus-visible) {
  outline: 2px solid var(--visual-evergreen);
  outline-offset: 3px;
}
@media (max-width: 430px) {
  #app .tool-disclosure > summary {
    padding: 10px;
    gap: 8px;
  }
  #app .tool-disclosure :deep(.tool-disclosure-links) {
    grid-template-columns: minmax(0, 1fr);
  }
}
:root[data-accessibility-large-text] #app .tool-disclosure :deep(.tool-disclosure-links) {
  grid-template-columns: minmax(0, 1fr);
}
:root[data-accessibility-high-contrast] #app .tool-disclosure,
:root[data-accessibility-high-contrast] #app .tool-disclosure :deep(.tool-disclosure-links > a) {
  border-color: var(--theme-line);
  background: var(--theme-surface);
}
:root[data-accessibility-high-contrast]
  .tool-disclosure
  :is(strong, small, .tool-disclosure-state) {
  color: var(--theme-ink);
}
@media (forced-colors: active) {
  #app .tool-disclosure,
  #app .tool-disclosure :deep(.tool-disclosure-links > a) {
    border: 1px solid ButtonText;
    background: Canvas;
    color: CanvasText;
  }
}
</style>
