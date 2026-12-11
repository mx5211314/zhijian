<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Accessibility, Check, Moon, Pause, Sun, Type } from '@lucide/vue'
import { useAccessibilityStore } from '../stores/accessibility'

const accessibility = useAccessibilityStore()
const route = useRoute()
const settings = ref<HTMLDetailsElement>()
const saved = ref(true)

function close() {
  if (settings.value?.open) settings.value.open = false
}
function outside(event: PointerEvent) {
  if (event.target instanceof Node && !settings.value?.contains(event.target)) close()
}
function escape(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !settings.value?.open) return
  close()
  settings.value.querySelector('summary')?.focus()
}

watch(() => route.fullPath, close)
onMounted(() => {
  document.addEventListener('pointerdown', outside, true)
  document.addEventListener('keydown', escape)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', outside, true)
  document.removeEventListener('keydown', escape)
})

function persist() {
  saved.value = accessibility.persist()
}
</script>

<template>
  <details ref="settings" class="accessibility-settings">
    <summary aria-label="打开易用设置">
      <Accessibility :size="19" aria-hidden="true" />
      <span>易用设置</span>
    </summary>
    <section class="accessibility-settings-panel" aria-label="长辈与易用模式">
      <h2>长辈与易用模式</h2>
      <p class="accessibility-settings-intro">按自己的习惯调整，不影响其他家人的设备。</p>

      <label class="accessibility-setting">
        <span class="accessibility-setting-copy">
          <Type :size="19" aria-hidden="true" />
          <span><strong>大字和大按钮</strong><small>放大阅读文字与常用操作</small></span>
        </span>
        <input v-model="accessibility.preferences.largeText" type="checkbox" @change="persist" />
      </label>

      <label class="accessibility-setting">
        <span class="accessibility-setting-copy">
          <Check :size="19" aria-hidden="true" />
          <span><strong>简洁首页</strong><small>优先显示照片、动态和发布记录</small></span>
        </span>
        <input v-model="accessibility.preferences.simpleHome" type="checkbox" @change="persist" />
      </label>

      <label class="accessibility-setting">
        <span class="accessibility-setting-copy">
          <Accessibility :size="19" aria-hidden="true" />
          <span><strong>高对比度</strong><small>增强文字、边框和键盘焦点对比</small></span>
        </span>
        <input v-model="accessibility.preferences.highContrast" type="checkbox" @change="persist" />
      </label>

      <label class="accessibility-setting">
        <span class="accessibility-setting-copy">
          <Pause :size="19" aria-hidden="true" />
          <span><strong>减少动态效果</strong><small>关闭非必要动画，始终尊重系统设置</small></span>
        </span>
        <input
          v-model="accessibility.preferences.reducedMotion"
          type="checkbox"
          @change="persist"
        />
      </label>

      <label class="accessibility-setting">
        <span class="accessibility-setting-copy">
          <Sun v-if="accessibility.preferences.darkMode" :size="19" aria-hidden="true" />
          <Moon v-else :size="19" aria-hidden="true" />
          <span
            ><strong>深色模式</strong><small>降低夜间亮度，页面内容和照片仍保持清晰</small></span
          >
        </span>
        <input v-model="accessibility.preferences.darkMode" type="checkbox" @change="persist" />
      </label>

      <p class="accessibility-settings-status" role="status" aria-live="polite">
        {{ saved ? '偏好保存在此设备。' : '此设备目前无法保存偏好，设置仍可使用。' }}
      </p>
    </section>
  </details>
</template>
