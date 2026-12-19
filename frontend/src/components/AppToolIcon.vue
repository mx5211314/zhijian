<script setup lang="ts">
import { computed, type Component } from 'vue'
import {
  Archive,
  BookHeart,
  Bookmark,
  CheckCheck,
  CircleHelp,
  Clock3,
  Compass,
  Download,
  FilePenLine,
  Heart,
  Hourglass,
  Import,
  ShieldCheck,
  Trash2,
} from '@lucide/vue'

const props = withDefaults(defineProps<{ name: string; size?: number }>(), { size: 18 })
const icons: Record<string, Component> = {
  archive: Archive,
  book: BookHeart,
  bookmark: Bookmark,
  check: CheckCheck,
  help: CircleHelp,
  clock: Clock3,
  compass: Compass,
  download: Download,
  draft: FilePenLine,
  journal: FilePenLine,
  heart: Heart,
  hourglass: Hourglass,
  import: Import,
  shield: ShieldCheck,
  trash: Trash2,
}
const icon = computed(() => icons[props.name] ?? CircleHelp)
</script>
<template><component :is="icon" :size="size" aria-hidden="true" /></template>
