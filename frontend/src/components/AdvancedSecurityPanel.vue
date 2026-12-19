<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Fingerprint, LoaderCircle, ShieldCheck, Trash2 } from '@lucide/vue'
import PasswordInput from './PasswordInput.vue'
import {
  advancedSecurity,
  passkeyError,
  passkeySupported,
  type AdvancedSecurityStatus,
  type TotpSetup,
  type TrustedDevice,
} from '../lib/advanced-security'
import { errorMessage } from '../lib/api'
import { securityDate } from '../lib/account-devices'
import { useConfirmationStore } from '../stores/confirmation'

const state = ref<AdvancedSecurityStatus>(),
  trusts = ref<TrustedDevice[]>([])
const password = ref(''),
  code = ref(''),
  name = ref('我的 Passkey'),
  setup = ref<TotpSetup>()
const error = ref(''),
  message = ref(''),
  busy = ref(''),
  loading = ref(false)
const dialogs = useConfirmationStore(),
  supported = passkeySupported()
const proof = computed(() => ({ currentPassword: password.value, code: code.value || undefined }))
let disposed = false
async function load() {
  if (loading.value) return
  loading.value = true
  try {
    const [status, devices] = await Promise.all([
      advancedSecurity.status(),
      advancedSecurity.trusted(),
    ])
    if (!disposed) {
      state.value = status
      trusts.value = devices
    }
  } catch (cause) {
    if (!disposed) error.value = errorMessage(cause)
  } finally {
    loading.value = false
  }
}
async function run(action: string, work: () => Promise<unknown>, success: string) {
  if (busy.value || loading.value) return
  busy.value = action
  error.value = message.value = ''
  try {
    await work()
    if (disposed) return
    password.value = code.value = ''
    message.value = success
    window.dispatchEvent(new Event('between:security-updated'))
    await load()
  } catch (cause) {
    if (!disposed) error.value = passkeyError(cause) ?? errorMessage(cause)
  } finally {
    busy.value = ''
  }
}
function beginSetup() {
  void run(
    'setup',
    async () => {
      setup.value = await advancedSecurity.setup(password.value)
    },
    '密钥已生成，请加入验证器后输入验证码。',
  )
}
function cancelSetup() {
  setup.value = undefined
  code.value = ''
}
function enable() {
  void run(
    'enable',
    async () => {
      await advancedSecurity.enable(code.value)
      setup.value = undefined
    },
    '双因素验证已开启，其他登录与信任设备已撤销。',
  )
}
async function disable() {
  if (
    !(await dialogs.ask({
      title: '关闭双因素验证？',
      message: '关闭后密码登录不再需要验证器验证码。其他登录和信任设备会撤销。',
      confirmLabel: '关闭双因素验证',
      tone: 'danger',
    }))
  )
    return
  void run(
    'disable',
    () => advancedSecurity.disable(proof.value),
    '双因素验证已关闭，其他登录与信任设备已撤销。',
  )
}
async function remove(id: string, keyName: string) {
  if (
    !(await dialogs.ask({
      title: '移除 Passkey？',
      message: '移除后无法再使用“' + keyName + '”登录。',
      confirmLabel: '移除 Passkey',
      tone: 'danger',
    }))
  )
    return
  void run(id, () => advancedSecurity.removePasskey(id, proof.value), 'Passkey 已移除。')
}
onMounted(() => {
  void load()
  window.addEventListener('between:security-updated', reload)
})
function reload() {
  if (!busy.value) void load()
}
onBeforeUnmount(() => {
  disposed = true
  setup.value = undefined
  password.value = code.value = ''
  window.removeEventListener('between:security-updated', reload)
})
</script>

<template>
  <section
    id="advanced-security"
    class="paper-panel p-5 sm:p-6 mb-5 min-w-0"
    aria-labelledby="advanced-security-heading"
    :aria-busy="loading || !!busy"
  >
    <h2 id="advanced-security-heading" class="flex gap-2 items-center text-[15px]">
      <ShieldCheck :size="18" />高级登录保护
    </h2>
    <p class="field-hint mt-2">用 Passkey 快捷登录，或为密码加上验证器保护。</p>
    <p v-if="loading && !state" role="status" class="field-hint mt-4">正在读取高级安全设置…</p>
    <p v-if="error" class="error-text mt-4 break-words" role="alert">
      {{ error }}
      <button v-if="!state" class="text-link" type="button" @click="load">重新读取</button>
    </p>
    <p v-if="message" role="status" class="field-hint mt-4">{{ message }}</p>
    <template v-if="state">
      <div class="mt-5 space-y-4 rounded-xl bg-[var(--theme-surface-soft)] p-4">
        <PasswordInput
          v-model="password"
          label="确认当前密码以管理高级安全"
          :disabled="!!busy || loading"
        />
        <label v-if="state.totpEnabled" class="field"
          ><span class="field-label">验证器验证码</span
          ><input
            v-model="code"
            class="input"
            inputmode="numeric"
            autocomplete="one-time-code"
            maxlength="6"
            pattern="[0-9]{6}"
            placeholder="6 位验证码"
            :disabled="!!busy || loading"
        /></label>
        <p class="field-hint">
          添加或移除 Passkey、关闭双因素验证时使用；验证码成功使用后，需等待下一次更新。
        </p>
      </div>
      <div class="mt-6 border-t border-[var(--theme-line)] pt-5">
        <h3 class="text-[14px] flex items-center gap-2">
          <Fingerprint :size="17" />Passkey / 生物识别登录
        </h3>
        <p class="field-hint mt-2">
          使用设备的指纹、面容或锁屏 PIN 确认。网站只保存公钥，生物识别数据留在你的设备。
        </p>
        <p v-if="!supported" class="field-hint mt-3">
          当前浏览器或地址不支持 Passkey。请使用支持的浏览器访问 HTTPS 网站，或在本机使用
          localhost。
        </p>
        <ul class="mt-3 divide-y divide-[var(--theme-line)]" aria-label="已保存的 Passkey">
          <li
            v-for="key in state.passkeys"
            :key="key.id"
            class="py-3 flex flex-wrap gap-3 items-center justify-between"
          >
            <div class="min-w-0 flex-1 basis-40">
              <p class="text-[13px] break-all">{{ key.name }}</p>
              <p class="field-hint mt-1">
                {{ key.lastUsedAt ? '最近使用：' + securityDate(key.lastUsedAt) : '尚未使用' }}
              </p>
            </div>
            <button
              type="button"
              class="button"
              :disabled="!!busy || loading || !password || (state.totpEnabled && code.length !== 6)"
              :aria-label="'移除 Passkey ' + key.name"
              @click="remove(key.id, key.name)"
            >
              <Trash2 :size="14" />移除
            </button>
          </li>
        </ul>
        <p v-if="!state.passkeys.length" class="field-hint mt-3">还没有添加 Passkey。</p>
        <form
          class="mt-4 space-y-3"
          @submit.prevent="
            run(
              'passkey',
              () => advancedSecurity.addPasskey(proof, name),
              'Passkey 已添加，下次可直接使用设备验证登录。',
            )
          "
        >
          <label class="field"
            ><span class="field-label">Passkey 名称</span
            ><input
              v-model="name"
              class="input"
              maxlength="60"
              required
              placeholder="例如：我的手机"
              :disabled="!!busy || loading"
          /></label>
          <button
            type="submit"
            class="button"
            :disabled="
              !supported ||
              !!busy ||
              loading ||
              !password ||
              (state.totpEnabled && code.length !== 6) ||
              state.passkeys.length >= 10
            "
          >
            <LoaderCircle v-if="busy === 'passkey'" :size="14" class="spinner" /><Fingerprint
              v-else
              :size="14"
            />添加 Passkey
          </button>
        </form>
      </div>
      <div class="mt-6 border-t border-[var(--theme-line)] pt-5">
        <h3 class="text-[14px]">
          双因素验证
          <span class="text-[12px] text-[var(--theme-ink)]">{{
            state.totpEnabled ? '已开启' : '未开启'
          }}</span>
        </h3>
        <p class="field-hint mt-2">
          开启后，密码登录还需验证器的 6 位动态验证码。Passkey 已包含设备身份验证。
        </p>
        <p v-if="!state.totpAvailable" class="field-hint mt-3">
          站点尚未配置验证器加密密钥，请联系管理员开放。
        </p>
        <template v-if="!state.totpEnabled">
          <button
            v-if="!setup"
            type="button"
            class="button mt-4"
            :disabled="!state.totpAvailable || !!busy || loading || !password"
            @click="beginSetup"
          >
            设置验证器
          </button>
          <form v-else class="mt-4 space-y-4" @submit.prevent="enable">
            <p class="field-hint">
              在 Google Authenticator、Microsoft Authenticator
              等验证器中选择“手动输入密钥”，类型选择“基于时间”。密钥仅本次展示，请勿分享。
            </p>
            <label class="field"
              ><span class="field-label">验证器配置密钥</span
              ><input
                class="input font-mono text-[12px]"
                readonly
                :value="setup.secret"
                aria-label="验证器配置密钥"
                @focus="($event.target as HTMLInputElement).select()"
            /></label>
            <a :href="setup.uri" class="text-link">在本机验证器中打开配置</a>
            <label class="field"
              ><span class="field-label">输入验证码以开启双因素验证</span
              ><input
                v-model="code"
                class="input"
                inputmode="numeric"
                autocomplete="one-time-code"
                maxlength="6"
                pattern="[0-9]{6}"
                required
                placeholder="6 位验证码"
                :disabled="!!busy || loading"
            /></label>
            <div class="flex gap-3 flex-wrap">
              <button
                type="submit"
                class="button button-primary"
                :disabled="!!busy || loading || code.length !== 6"
              >
                确认开启双因素验证</button
              ><button
                type="button"
                class="button"
                :disabled="!!busy || loading"
                @click="cancelSetup"
              >
                取消设置
              </button>
            </div>
          </form>
        </template>
        <button
          v-else
          type="button"
          class="button mt-4"
          :disabled="!!busy || loading || !password || code.length !== 6"
          @click="disable"
        >
          关闭双因素验证
        </button>
        <p class="field-hint mt-3">
          请先保管好恢复码或验证找回邮箱。验证器遗失时可找回账号，找回会解除旧验证器与 Passkey。
        </p>
      </div>
      <div class="mt-6 border-t border-[var(--theme-line)] pt-5">
        <h3 class="text-[14px]">信任设备</h3>
        <p class="field-hint mt-2">
          完成登录验证码时，可信任当前设备 30
          天。公用设备请勿勾选。退出其他设备或修改密码会撤销信任。
        </p>
        <p v-if="!trusts.length" class="field-hint mt-3">暂无信任设备。</p>
        <ul aria-label="信任设备" class="mt-3 divide-y divide-[var(--theme-line)]">
          <li
            v-for="device in trusts"
            :key="device.id"
            class="py-3 flex flex-wrap items-center justify-between gap-3"
          >
            <div class="min-w-0 flex-1 basis-40">
              <p class="text-[13px] break-words">
                {{ device.name }}{{ device.current ? ' · 当前设备' : '' }}
              </p>
              <p class="field-hint mt-1">到期：{{ securityDate(device.expiresAt) }}</p>
            </div>
            <button
              type="button"
              class="button"
              :disabled="!!busy || loading"
              :aria-label="'撤销信任 ' + device.name"
              @click="
                run(
                  device.id,
                  () => advancedSecurity.revokeTrust(device.id),
                  '已撤销信任，下次密码登录需要验证器验证码。',
                )
              "
            >
              撤销信任
            </button>
          </li>
        </ul>
      </div>
    </template>
  </section>
</template>
