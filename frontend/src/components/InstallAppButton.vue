<script setup lang="ts">
import { ref } from 'vue'
import { installPrompt } from '../lib/pwa'
import BaseModal from './BaseModal.vue'
import { errorMessage } from '../lib/api'
const help = ref(false),
  busy = ref(false),
  error = ref('')
const installed = ref(
  window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true,
)
async function install() {
  const prompt = installPrompt.value
  if (!prompt) {
    help.value = true
    return
  }
  busy.value = true
  error.value = ''
  try {
    await prompt.prompt()
    if ((await prompt.userChoice).outcome === 'accepted') installed.value = true
  } catch (cause) {
    error.value = errorMessage(cause)
    help.value = true
  } finally {
    installPrompt.value = undefined
    busy.value = false
  }
}
</script>
<template>
  <button v-if="!installed" type="button" class="button install-app-button mt-4" :disabled="busy" @click="install">
    添加到手机桌面
  </button>
  <p v-else class="field-hint mt-4">已从独立窗口打开之间</p>
  <BaseModal :open="help" title="把之间放到手机桌面" @close="help = false">
    <p v-if="error" class="error-text" role="alert">{{ error }}</p>
    <div class="space-y-4">
      <p>
        iPhone / iPad：用 Safari 打开网站，点击“分享”，再选择“添加到主屏幕”，开启“作为网页 App
        打开”。
      </p>
      <p>Android：用 Chrome 或 Edge 打开网站，从浏览器菜单选择“安装应用”或“添加到主屏幕”。</p>
      <p class="field-hint">
        请使用 HTTPS 网站地址；首次联网打开完成后，桌面入口可进入本机写作空间。
      </p>
      <button type="button" class="button button-primary" @click="help = false">知道了</button>
    </div>
  </BaseModal>
</template>
