<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { User } from '../types'
import { avatarText } from '../lib/avatar-label'
import ResponsiveImage from './ResponsiveImage.vue'
const props = withDefaults(
  defineProps<{
    user: Pick<User, 'displayName' | 'avatarColor'> & Partial<Pick<User, 'avatarUrl'>>
    size?: number
  }>(),
  { size: 38 },
)
const label = computed(() => avatarText(props.user.displayName))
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
    role="img"
    :class="'avatar-' + user.avatarColor"
    :style="{
      width: size + 'px',
      height: size + 'px',
      fontSize: Math.max(5, (size - 4) * label.scale) + 'px',
    }"
    :aria-label="user.displayName + '的头像'"
  >
    <ResponsiveImage
      v-if="user.avatarUrl && !failed"
      :key="user.avatarUrl"
      :src="user.avatarUrl"
      :sizes="size + 'px'"
      alt=""
      class="avatar-photo"
      referrerpolicy="no-referrer"
      @error="failed = true"
    />
    <span v-else class="avatar-text" aria-hidden="true">{{ label.text }}</span>
  </span>
</template>
<style scoped>
.avatar {
  flex-shrink: 0;
  vertical-align: middle;
}
.avatar-photo {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center;
  border-radius: inherit;
}
</style>
