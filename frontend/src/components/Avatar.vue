<script setup lang="ts">
import { computed } from 'vue'
import type { User } from '../types'
const props = withDefaults(
  defineProps<{ user: Pick<User, 'displayName' | 'avatarColor'>; size?: number }>(),
  { size: 38 },
)
const label = computed(() => props.user.displayName.slice(-2))
</script>
<template>
  <span
    class="avatar"
    :class="'avatar-' + user.avatarColor"
    :style="{ width: size + 'px', height: size + 'px', fontSize: Math.max(11, size * 0.3) + 'px' }"
    :aria-label="user.displayName"
    >{{ label }}</span
  >
</template>
