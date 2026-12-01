<script setup lang="ts">
import type { Mention } from '../types'
defineProps<{ mentions?: Mention[] }>()
</script>
<template><p v-if="mentions?.length" class="mention-tags" aria-label="提及的圈友"><span v-for="person in mentions" :key="person.id">@{{ person.displayName }}</span></p></template>
