<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { loadFootprintCities, type FootprintCity } from '../lib/footprint-cities'
const props = defineProps<{ disabled?: boolean }>()
const emit = defineEmits<{ pick: [city: FootprintCity] }>()
const query = ref(''),
  cities = ref<FootprintCity[]>([]),
  loading = ref(false),
  error = ref(''),
  expanded = ref(false)
let active = true
async function load() {
  expanded.value = true
  if (cities.value.length || loading.value) return
  loading.value = true
  error.value = ''
  try {
    const result = await loadFootprintCities()
    if (active) cities.value = result
  } catch {
    if (active) error.value = '城市列表暂时无法读取，可继续在地图上选点。'
  } finally {
    if (active) loading.value = false
  }
}
const matches = computed(() => {
  const text = query.value.trim().toLocaleLowerCase()
  return cities.value
    .filter((c) => text.length >= 1 && `${c[0]} ${c[1]}`.toLocaleLowerCase().includes(text))
    .sort((a, b) => b[4] - a[4])
    .slice(0, 8)
})
function select(city: FootprintCity) {
  emit('pick', city)
  query.value = city[0]
  expanded.value = false
}
onBeforeUnmount(() => {
  active = false
})
</script>
<template>
  <div class="footprint-city-search">
    <label for="footprint-city-search"
      >先找一座城市 <span class="footprint-optional">选填</span></label
    ><input
      id="footprint-city-search"
      v-model="query"
      type="search"
      maxlength="100"
      :disabled="props.disabled"
      placeholder="输入杭州、上海或城市英文名"
      autocomplete="off"
      @focus="load"
      @input="expanded = true"
    />
    <div v-if="expanded && query.trim()" class="footprint-city-results">
      <button
        v-for="city in matches"
        :key="city[0] + city[2] + city[3]"
        type="button"
        :disabled="disabled"
        @click="select(city)"
      >
        <strong>{{ city[0] }}</strong
        ><span>{{ city[1] }} · {{ city[2].toFixed(2) }}, {{ city[3].toFixed(2) }}</span>
      </button>
      <p :aria-busy="loading" role="status" v-if="loading">正在展开城市列表…</p>
      <p v-else-if="error">{{ error }}</p>
      <p v-else-if="!matches.length">没有匹配城市，可直接在地图上选点。</p>
    </div>
  </div>
</template>
