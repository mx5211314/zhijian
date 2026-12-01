<script setup lang="ts">
import { ArrowUpRight, Camera, Link2 } from '@lucide/vue'
import type { MemoryGame } from '../lib/memory-games'
import { gameDateText, statusText } from '../lib/memory-games'

defineProps<{ game: MemoryGame }>()
</script>

<template>
  <article class="memory-game-card paper-panel">
    <div class="memory-game-card__icon" :class="game.kind === 'PHOTO_GUESS' ? 'is-photo' : 'is-story'">
      <Camera v-if="game.kind === 'PHOTO_GUESS'" :size="18" aria-hidden="true" />
      <Link2 v-else :size="18" aria-hidden="true" />
    </div>
    <div class="memory-game-card__body">
      <div class="memory-game-card__meta">
        <span>{{ game.kind === 'PHOTO_GUESS' ? '猜照片' : '故事配对' }}</span>
        <span>·</span>
        <span>{{ statusText(game) }}</span>
      </div>
      <h2>{{ game.title }}</h2>
      <p>{{ game.prompt }}</p>
      <div class="memory-game-card__footer">
        <span>{{ game.creator.displayName }} 发起 · {{ gameDateText(game.revealAt) }}揭晓</span>
        <ArrowUpRight :size="16" aria-hidden="true" />
      </div>
    </div>
  </article>
</template>
