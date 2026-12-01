<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { LoaderCircle } from '@lucide/vue'
import BaseModal from './BaseModal.vue'
import { useAuthStore } from '../stores/auth'
import { useSpaceStore } from '../stores/space'
import { api, errorMessage } from '../lib/api'
import { closeNotificationLocation, notificationId } from '../lib/notification-navigation'

const route = useRoute(), router = useRouter(), auth = useAuthStore(), space = useSpaceStore()
const loading = ref(false), error = ref(''), retryKey = ref(0)
const selected = computed(() => notificationId(route.query.notification))
let controller: AbortController | undefined
let ownedPostId: number | undefined

watch([() => route.fullPath, () => auth.user?.id, () => auth.contentHidden, retryKey], async () => {
  controller?.abort()
  const previous = ownedPostId
  ownedPostId = undefined
  if (previous && space.postId === previous) { space.postTarget = undefined; space.postId = undefined }
  loading.value = false
  error.value = ''
  if (route.query.notification === undefined || !auth.user || auth.contentHidden) return
  const id = selected.value
  if (!id) { error.value = '通知地址无效，请返回通知列表重新打开。'; return }
  const request = new AbortController(), userId = auth.user.id
  controller = request
  loading.value = true
  try {
    const item = await api.notification(id, request.signal)
    if (request.signal.aborted || selected.value !== id || auth.user?.id !== userId || auth.contentHidden) return
    ownedPostId = item.postId
    space.openNotification(item)
  } catch (cause) {
    if (!request.signal.aborted) error.value = errorMessage(cause)
  } finally {
    if (!request.signal.aborted) loading.value = false
  }
}, { immediate: true, flush: 'sync' })

// 关闭按钮、Escape 与浏览器返回共用同一个历史入口。
watch(() => space.postId, id => {
  if (id || !ownedPostId || !selected.value) return
  ownedPostId = undefined
  closeNotificationLocation(router, route)
}, { flush: 'sync' })
function close() { controller?.abort(); closeNotificationLocation(router, route) }
onBeforeUnmount(() => controller?.abort())
</script>

<template>
  <BaseModal :open="loading || !!error" title="打开通知记录" @close="close">
    <p :aria-busy="loading" v-if="loading" class="loading" role="status"><LoaderCircle :size="20" class="spinner" />正在打开通知记录…</p>
    <template v-else-if="error">
      <p class="error-text" role="alert">{{ error }}</p>
      <button v-if="selected" type="button" class="button mt-4" @click="retryKey++">重试打开通知</button>
    </template>
  </BaseModal>
</template>
