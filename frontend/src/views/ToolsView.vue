<script setup lang="ts">
import { computed, ref } from 'vue'
import { ArrowUpRight, Search, X } from '@lucide/vue'
import { filterAppTools } from '../lib/app-tools'
import AppToolIcon from '../components/AppToolIcon.vue'
import PageHeader from '../components/PageHeader.vue'

const search = ref('')
const groups = computed(() => filterAppTools(search.value))
</script>
<template>
  <section class="tools-page">
    <PageHeader title="全部工具" description="常用的放在手边，其他的在这里。">
      <template #actions>
        <label class="tools-search">
          <Search :size="17" aria-hidden="true" />
          <input
            v-model="search"
            type="search"
            aria-label="搜索工具"
            placeholder="搜索工具或用途"
            maxlength="100"
          />
          <button
            v-if="search"
            type="button"
            class="icon-button"
            aria-label="清空工具搜索"
            @click="search = ''"
          >
            <X :size="16" />
          </button>
        </label>
      </template>
    </PageHeader>
    <section
      v-for="group in groups"
      :key="group.title"
      class="tool-directory-group"
      :aria-label="group.title"
    >
      <h2>{{ group.title }}</h2>
      <nav class="tool-directory-grid" :aria-label="group.title + '工具'">
        <RouterLink
          v-for="tool in group.tools"
          :key="tool.path"
          :to="tool.path"
          class="tool-directory-entry"
        >
          <span class="tool-directory-icon"><AppToolIcon :name="tool.icon" /></span>
          <span class="tool-directory-copy"
            ><strong>{{ tool.title }}</strong
            ><small>{{ tool.description }}</small></span
          >
          <ArrowUpRight :size="16" aria-hidden="true" />
        </RouterLink>
      </nav>
    </section>
    <p v-if="!groups.length" class="tools-empty" role="status">
      没有找到这个工具。试试“草稿”“备份”或“账号”。<button
        type="button"
        class="text-link"
        @click="search = ''"
      >
        显示全部工具
      </button>
    </p>
  </section>
</template>
