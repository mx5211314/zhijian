<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Laptop, LoaderCircle, LogOut, RefreshCw } from '@lucide/vue'
import { useRouter } from 'vue-router'
import { accountDevices, securityDate, type LoginDevice } from '../lib/account-devices'
import { errorMessage } from '../lib/api'
import { useAuthStore } from '../stores/auth'
import { useSpaceStore } from '../stores/space'
import { useConfirmationStore } from '../stores/confirmation'

const auth = useAuthStore(),
  space = useSpaceStore(),
  router = useRouter()
const dialogs = useConfirmationStore()
const devices = ref<LoginDevice[]>([]),
  loading = ref(false),
  busy = ref('')
const error = ref(''),
  message = ref(''),
  loaded = ref(false)
const others = computed(() => devices.value.filter((device) => !device.current).length)
let disposed = false
let loadVersion = 0

async function load() {
  if (loading.value || busy.value) return
  const version = ++loadVersion
  loading.value = true
  error.value = ''
  try {
    const result = await accountDevices.list()
    if (!disposed && version === loadVersion) {
      devices.value = result
      loaded.value = true
    }
  } catch (cause) {
    if (!disposed && version === loadVersion) error.value = errorMessage(cause)
  } finally {
    if (version === loadVersion) loading.value = false
  }
}

async function revoke(device: LoginDevice) {
  if (busy.value || loading.value) return
  if (
    !(await dialogs.ask({
      title: device.current ? '退出当前设备？' : '退出这台设备？',
      message: device.current
        ? '当前页面将回到登录页，需要重新登录才能继续使用。'
        : device.name + ' 将在下次请求时退出，需要重新登录才能继续使用。',
      confirmLabel: '确认退出',
      tone: 'danger',
    }))
  )
    return
  if (busy.value || disposed) return
  busy.value = device.id
  error.value = message.value = ''
  try {
    const result = await accountDevices.revoke(device.id)
    if (disposed) return
    if (result.current) {
      auth.contentHidden = true
      auth.user = null
      space.reset()
      await router.replace({ path: '/login', query: { signedOut: '1' } }).catch(() => {})
      return
    }
    devices.value = devices.value.filter((item) => item.id !== device.id)
    message.value = '该设备已退出。'
    window.dispatchEvent(new Event('between:security-updated'))
  } catch (cause) {
    if (!disposed) error.value = errorMessage(cause)
  } finally {
    busy.value = ''
  }
}

async function logoutOthers() {
  if (busy.value || loading.value || !loaded.value) return
  if (
    !(await dialogs.ask({
      title: '退出其他设备？',
      message: '保留当前设备的登录，其他浏览器和设备都需要重新登录。',
      confirmLabel: '退出其他设备',
      tone: 'danger',
    }))
  )
    return
  if (busy.value || disposed) return
  busy.value = 'others'
  error.value = message.value = ''
  try {
    await accountDevices.logoutOthers()
    if (disposed) return
    devices.value = devices.value.filter((device) => device.current)
    message.value = '其他设备已退出，当前设备保持登录。'
    window.dispatchEvent(new Event('between:security-updated'))
  } catch (cause) {
    if (!disposed) error.value = errorMessage(cause)
  } finally {
    busy.value = ''
  }
}
function focus() {
  if (document.visibilityState === 'visible') void load()
}
onMounted(() => {
  void load()
  window.addEventListener('focus', focus)
  window.addEventListener('between:security-updated', focus)
  document.addEventListener('visibilitychange', focus)
})
onBeforeUnmount(() => {
  disposed = true
  loadVersion++
  window.removeEventListener('focus', focus)
  window.removeEventListener('between:security-updated', focus)
  document.removeEventListener('visibilitychange', focus)
})
</script>

<template>
  <section class="paper-panel p-5 sm:p-6 mb-5" aria-labelledby="login-devices-heading">
    <div class="flex items-start justify-between gap-3">
      <div>
        <h2 id="login-devices-heading" class="flex gap-2 items-center text-[15px]">
          <Laptop :size="18" aria-hidden="true" />登录设备
          <span v-if="loaded" class="text-[12px] text-[var(--theme-ink)]">{{ devices.length }} 台</span>
        </h2>
        <p class="field-hint mt-2">查看最近活动，随时收回设备的登录权限。</p>
      </div>
      <button
        type="button"
        class="icon-button shrink-0"
        aria-label="刷新登录设备"
        :disabled="loading || !!busy"
        @click="load"
      >
        <RefreshCw :size="15" :class="{ spinner: loading }" />
      </button>
    </div>
    <p :aria-busy="loading" v-if="loading && !loaded" role="status" class="field-hint mt-4">正在读取登录设备…</p>
    <p v-if="error" role="alert" class="error-text mt-4">
      {{ error }}
      <button type="button" class="text-link" :disabled="loading || !!busy" @click="load">
        重新读取
      </button>
    </p>
    <p v-if="message" role="status" class="field-hint mt-4">{{ message }}</p>
    <ul v-if="devices.length" class="mt-3 divide-y divide-[var(--theme-line)]" aria-label="已登录设备">
      <li
        v-for="device in devices"
        :key="device.id"
        class="py-4 flex flex-wrap items-start justify-between gap-3"
      >
        <div class="min-w-0 flex-1 basis-52">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-[14px] font-medium break-words">{{ device.name }}</span>
            <span
              v-if="device.current"
              class="rounded-full bg-[var(--theme-accent-soft)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--theme-accent)]"
              >当前设备</span
            >
          </div>
          <p class="field-hint mt-2">
            最近活动：<time :datetime="device.lastActiveAt">{{
              securityDate(device.lastActiveAt)
            }}</time>
          </p>
          <p class="field-hint mt-1">
            登录时间：<time :datetime="device.signedInAt">{{
              securityDate(device.signedInAt)
            }}</time>
          </p>
          <p class="field-hint mt-1">网络：{{ device.addressHint }}</p>
        </div>
        <button
          type="button"
          class="button shrink-0"
          :disabled="!!busy || loading"
          :aria-label="'退出' + (device.current ? '当前设备' : device.name)"
          @click="revoke(device)"
        >
          <LoaderCircle v-if="busy === device.id" :size="13" class="spinner" /><LogOut
            v-else
            :size="13"
          />退出
        </button>
      </li>
    </ul>
    <p v-else-if="loaded && !loading" class="field-hint mt-4">暂无有效设备，请刷新后重试。</p>
    <div class="mt-3 border-t border-[var(--theme-line)] pt-4">
      <button
        type="button"
        class="button"
        :disabled="!loaded || loading || !!busy"
        @click="logoutOthers"
      >
        <LoaderCircle v-if="busy === 'others'" :size="14" class="spinner" /><LogOut
          v-else
          :size="14"
        />
        {{ busy === 'others' ? '正在退出其他设备…' : '一键退出其他设备' }}
        <span v-if="others">（{{ others }}）</span>
      </button>
      <p class="field-hint mt-3">
        同一浏览器的标签页共用一条登录。设备名称仅供辨认；网络地址已脱敏。时间均为北京时间。
      </p>
    </div>
  </section>
</template>
