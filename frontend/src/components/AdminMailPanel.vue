<script setup lang="ts">
import AppSelect from './AppSelect.vue'
import { computed, onMounted, ref, useId, watch } from 'vue'
import {
  ArrowRight,
  CircleCheck,
  ExternalLink,
  KeyRound,
  LoaderCircle,
  Mail,
  ShieldCheck,
} from '@lucide/vue'
import { api, errorMessage } from '../lib/api'
import type { AdminMailSettings } from '../types'
import PasswordInput from './PasswordInput.vue'

const id = useId()
const settings = ref<AdminMailSettings>(),
  loading = ref(false),
  busy = ref(false),
  error = ref(''),
  message = ref('')
const host = ref(''),
  port = ref(587),
  username = ref(''),
  from = ref(''),
  security = ref<'TLS' | 'STARTTLS'>('TLS'),
  password = ref(''),
  currentPassword = ref('')
const localUrl = 'http://127.0.0.1:5173/admin?section=mail'
const provider = ref<'qq' | 'custom'>('qq'),
  advanced = ref(false)
const stateLabel = computed(() =>
  settings.value?.enabled ? '已开启发送' : settings.value?.configured ? '已配置，未开启' : '待配置',
)
function applyProvider() {
  password.value = ''
  if (provider.value === 'qq') {
    host.value = 'smtp.qq.com'
    port.value = 465
    security.value = 'TLS'
    username.value = from.value
  }
  advanced.value = provider.value === 'custom'
}
watch(from, (value, old) => {
  if (!username.value || username.value === old) username.value = value
})
async function load() {
  loading.value = true
  error.value = ''
  try {
    const result = await api.adminMail()
    settings.value = result
    host.value = result.host
    port.value = result.port
    username.value = result.username
    from.value = result.from
    security.value = result.security === 'TLS' ? 'TLS' : 'STARTTLS'
    provider.value = !result.host || result.host === 'smtp.qq.com' ? 'qq' : 'custom'
    if (!result.configured && !result.host) applyProvider()
    advanced.value =
      provider.value === 'custom' || (!!result.username && result.username !== result.from)
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    loading.value = false
  }
}
onMounted(load)
async function save(enabled: boolean) {
  if (busy.value || !settings.value?.canConfigureLocally) return
  if (!currentPassword.value) {
    error.value = '请输入当前管理员账号的登录密码确认。'
    return
  }
  if (
    enabled &&
    (!host.value.trim() ||
      !username.value.trim() ||
      !from.value.trim() ||
      (!password.value && !settings.value.configured))
  ) {
    error.value = '请填写发信主机、邮箱和 SMTP 授权码。不要使用邮箱登录密码。'
    return
  }
  busy.value = true
  error.value = ''
  message.value = ''
  try {
    settings.value = await api.updateAdminMail({
      enabled,
      host: host.value.trim(),
      port: port.value,
      username: username.value.trim(),
      from: from.value.trim(),
      security: security.value,
      password: password.value,
      currentPassword: currentPassword.value,
    })
    password.value = currentPassword.value = ''
    message.value = enabled
      ? '发信连接与账号授权验证通过，已开启验证码发送。下一步请绑定自己的邮箱，确认真实收到验证码；当前还不能据此确认投递成功。'
      : '邮箱发送已关闭，已绑定地址与恢复码会保留。'
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <section class="admin-mail-panel" aria-label="邮件服务配置">
    <div class="admin-section-heading">
      <span class="admin-section-icon"><Mail :size="24" /></span>
      <div>
        <h2>邮箱找回密码</h2>
        <p>为网站配置一个发信邮箱，用户就能接收找回密码的验证码。</p>
      </div>
      <span class="admin-state" :class="{ enabled: settings?.enabled }">{{
        loading ? '检查中' : settings ? stateLabel : '状态未确认'
      }}</span>
    </div>
    <p :aria-busy="loading" role="status" v-if="loading" class="loading">
      <LoaderCircle class="spinner" :size="18" />正在检查邮件状态…
    </p>
    <p v-if="error" class="error-text" role="alert">{{ error }}</p>
    <button v-if="!settings && !loading" type="button" class="button" @click="load">
      重新查看邮件状态
    </button>
    <p v-if="message" class="admin-success" role="status">
      <CircleCheck :size="18" />{{ message }}
    </p>
    <div class="mail-recovery-intro">
      <h3><KeyRound :size="18" />用户怎样找回密码？</h3>
      <p>
        你在这里配置网站统一使用的<strong>发信邮箱</strong>。用户在自己的“账号安全”中绑定并验证<strong>收件邮箱</strong>，忘记密码时就能接收验证码、设置新密码。
      </p>
      <ol class="mail-recovery-steps">
        <li>
          <span>1</span><strong>站长配置发信</strong><small>只配一次，为所有用户发送验证码</small>
        </li>
        <li>
          <span>2</span><strong>用户验证邮箱</strong><small>每位用户绑定自己的常用邮箱</small
          ><RouterLink to="/security" class="text-link"
            >去绑定我的邮箱 <ArrowRight :size="13"
          /></RouterLink>
        </li>
        <li>
          <span>3</span><strong>忘记密码时找回</strong><small>填写账号和已验证邮箱，收码重设</small
          ><RouterLink to="/recover/email" class="text-link"
            >查看邮箱找回页 <ArrowRight :size="13"
          /></RouterLink>
        </li>
      </ol>
      <p class="field-hint">
        用户需要提前绑定并验证邮箱。这里的设置不会自动为任何账号绑定邮箱，也不会修改现有密码。
      </p>
    </div>
    <template v-if="settings && !settings.canConfigureLocally"
      ><div class="admin-mail-local-note">
        <ShieldCheck :size="24" />
        <div>
          <h3>授权码只在本机填写</h3>
          <p>
            请在运行网站的电脑上打开本机入口配置发信邮箱。此入口只用于站长设置；普通用户从“账号安全”绑定邮箱即可，不需要填写
            SMTP。
          </p>
          <a :href="localUrl" target="_blank" rel="noopener noreferrer" class="button"
            >打开本机邮件配置 <ExternalLink :size="15"
          /></a>
        </div>
      </div>
      <p v-if="settings.enabled" class="field-hint mt-4">
        邮件服务已启用，修改配置仍需回到本机入口。
      </p></template
    >
    <form :aria-busy="busy" v-else-if="settings" class="admin-mail-form" @submit.prevent="save(true)">
      <fieldset :disabled="busy" class="admin-mail-fields">
        <div class="mail-setup-heading">
          <span>第 1 步</span>
          <h3>选择网站的发信邮箱</h3>
        </div>
        <label class="field"
          ><span :id="id + '-provider-label'" class="field-label">发信邮箱服务商</span
          ><AppSelect
            v-model="provider"
            class="input"
            :aria-labelledby="id + '-provider-label'"
            @change="applyProvider"
          >
            <option value="qq">QQ 邮箱</option>
            <option value="custom">其他邮箱 / 企业邮箱</option>
          </AppSelect></label
        >
        <label class="field"
          ><span :id="id + '-from-label'" class="field-label">网站发信邮箱</span
          ><input
            v-model="from"
            :aria-labelledby="id + '-from-label'"
            :aria-describedby="id + '-from-hint'"
            class="input"
            type="email"
            maxlength="254"
            required
            placeholder="例如：你专门用于网站发信的邮箱"
            autocomplete="off"
          /><span :id="id + '-from-hint'" class="field-hint"
            >验证码将从这个邮箱发给用户；用户可以绑定自己的其他邮箱。</span
          ></label
        >
        <div class="admin-mail-help">
          <p v-if="provider === 'qq'">
            已预填 QQ 邮箱的发信服务器、端口和加密方式。发信账号默认与上面的邮箱一致。
          </p>
          <p v-else>请向邮箱服务商查询 SMTP 设置，在下方填写服务器、端口、加密方式和发信账号。</p>
          <details class="mail-authorization-help">
            <summary>邮箱授权码在哪里获取？</summary>
            <ol>
              <li>登录你准备作为发信地址的邮箱官网，进入“设置”中的“账号与安全”或“收发信服务”。</li>
              <li>按服务商提示开启 SMTP 服务，完成本人验证，生成授权码 / 应用密码。</li>
              <li>
                把授权码填在下方。这里需要的是授权码，不是邮箱登录密码，也不是用户收到的 6
                位验证码。
              </li>
            </ol>
            <a
              v-if="provider === 'qq'"
              href="https://service.mail.qq.com/"
              target="_blank"
              rel="noopener noreferrer"
              class="text-link"
              >打开 QQ 邮箱官方帮助 <ExternalLink :size="13"
            /></a>
          </details>
        </div>
        <label class="field"
          ><span class="field-label">发信邮箱授权码</span
          ><input
            v-model="password"
            class="input"
            type="password"
            autocomplete="new-password"
            maxlength="500"
            :placeholder="
              settings.configured
                ? '留空保留原授权码；更换账号时需要重新填写'
                : '填写邮箱服务商生成的 SMTP 授权码'
            "
        /></label>
        <details
          :open="advanced"
          class="mail-advanced"
          @toggle="advanced = ($event.target as HTMLDetailsElement).open"
        >
          <summary>
            服务器与发信账号设置<small>{{
              provider === 'qq' ? 'QQ 邮箱已预填，可按需调整' : '按服务商要求填写'
            }}</small>
          </summary>
          <div class="mail-advanced-fields">
            <label class="field"
              ><span class="field-label">SMTP 主机</span
              ><input
                v-model="host"
                class="input"
                maxlength="253"
                placeholder="服务商提供的 SMTP 主机"
                autocomplete="off"
            /></label>
            <div class="admin-mail-two">
              <label class="field"
                ><span class="field-label">端口</span
                ><input
                  v-model.number="port"
                  class="input"
                  type="number"
                  min="1"
                  max="65535" /></label
              ><label class="field"
                ><span :id="id + '-security-label'" class="field-label">加密方式</span
                ><AppSelect v-model="security" class="input" :aria-labelledby="id + '-security-label'">
                  <option value="TLS">隐式 TLS（通常 465）</option>
                  <option value="STARTTLS">STARTTLS（通常 587）</option>
                </AppSelect></label
              >
            </div>
            <label class="field"
              ><span class="field-label">发信账号</span
              ><input
                v-model="username"
                class="input"
                maxlength="254"
                placeholder="你控制的发信邮箱 / SMTP 账号"
                autocomplete="off"
            /></label>
          </div>
        </details>
        <div class="mail-setup-heading">
          <span>第 2 步</span>
          <h3>确认身份并开启验证码发送</h3>
        </div>
        <PasswordInput
          v-model="currentPassword"
          label="当前管理员密码"
          :disabled="busy"
          :maxlength="72"
          placeholder="填写你登录“之间”网站的密码"
        />
        <p class="field-hint">
          这是当前管理员在“之间”的登录密码，用于确认修改发信设置。它与上面的邮箱授权码不同。
        </p>
      </fieldset>
      <div class="admin-mail-actions">
        <button type="submit" class="button button-primary" :disabled="busy">
          <LoaderCircle v-if="busy" :size="16" class="spinner" />{{
            busy ? '正在验证发信设置…' : '验证并开启邮箱验证码'
          }}</button
        ><button
          v-if="settings.enabled"
          type="button"
          class="button"
          :disabled="busy"
          @click="save(false)"
        >
          关闭邮件发送
        </button>
      </div>
      <p class="field-hint">
        开启后，请点击上方“去绑定我的邮箱”，实际申请并收到验证码，再验证一次“忘记密码”流程。连接校验通过只代表发信配置可连接，实际收件需另外确认。
      </p>
    </form>
  </section>
</template>
