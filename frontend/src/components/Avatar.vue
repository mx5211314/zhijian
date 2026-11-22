<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { User } from '../types'
const props = withDefaults(
  defineProps<{
    user: Pick<User, 'displayName' | 'avatarColor'> & Partial<Pick<User, 'avatarUrl'>>
    size?: number
  }>(),
  { size: 38 },
)
const label = computed(() => props.user.displayName.slice(-2))
const failed = ref(false)
watch(
  () => props.user.avatarUrl,
  () => {
    failed.value = false
  },
)
</script>
<template>
  <span
    class="avatar overflow-hidden"
    :class="'avatar-' + user.avatarColor"
    :style="{ width: size + 'px', height: size + 'px', fontSize: Math.max(11, size * 0.3) + 'px' }"
    :aria-label="user.displayName"
  >
    <img
      v-if="user.avatarUrl && !failed"
      :key="user.avatarUrl"
      :src="user.avatarUrl"
      alt=""
      class="size-full object-cover"
      referrerpolicy="no-referrer"
      @error="failed = true"
    />
    <template v-else>{{ label }}</template>
  </span>
</template>
