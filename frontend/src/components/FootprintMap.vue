<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Expand, Minus, Plus } from '@lucide/vue'
import { loadFootprintCities, type FootprintCity } from '../lib/footprint-cities'
import {
  projectLocation,
  routeSegments,
  unprojectLocation,
  type Footprint,
  type FootprintGroup,
} from '../lib/footprints'
const props = defineProps<{
  groups?: FootprintGroup[]
  selected?: string
  route?: Footprint[]
  picker?: boolean
  latitude?: number
  longitude?: number
}>()
const emit = defineEmits<{
  select: [key: string]
  pick: [point: { latitude: number; longitude: number }]
}>()
const svg = ref<SVGSVGElement>()
const land = ref<string[]>([]),
  landError = ref(false)
const cities = ref<FootprintCity[]>([])
const viewport = ref({ x: 0, y: 0, width: 1200, height: 600 })
const controller = new AbortController()
const markerRadius = computed(() => viewport.value.width / 70)
const cityLabels = computed(() => {
  const v = viewport.value
  const candidates = cities.value
    .filter((city) => {
      const p = projectLocation(city[2], city[3])
      return (
        p.x > v.x &&
        p.x < v.x + v.width - v.width / 16 &&
        p.y > v.y + v.height / 20 &&
        p.y < v.y + v.height - v.height / 15 &&
        (v.width < 180 || city[5] <= (v.width < 600 ? 2 : 1))
      )
    })
    .sort((a, b) => b[4] - a[4])
  const selected: { name: string; x: number; y: number }[] = []
  for (const city of candidates) {
    const point = projectLocation(city[2], city[3])
    if (
      selected.some(
        (p) => Math.abs(p.x - point.x) < v.width / 9 && Math.abs(p.y - point.y) < v.height / 11,
      )
    )
      continue
    if (
      markers.value.some(
        (p) => Math.abs(p.x - point.x) < v.width / 30 && Math.abs(p.y - point.y) < v.height / 18,
      )
    )
      continue
    selected.push({ name: city[0], ...point })
    if (selected.length >= 16) break
  }
  return selected
})
const current = computed(() =>
  Number.isFinite(props.latitude) && Number.isFinite(props.longitude)
    ? projectLocation(props.latitude!, props.longitude!)
    : undefined,
)
const routePaths = computed(() => routeSegments(props.route ?? []))
const markers = computed(() =>
  (props.groups ?? []).map((g) => ({ ...g, ...projectLocation(g.latitude, g.longitude) })),
)
const meridians = [-120, -60, 0, 60, 120]
const parallels = [-60, -30, 0, 30, 60]
async function loadLand() {
  landError.value = false
  try {
    const result = await fetch('/maps/footprint-land.json', {
      signal: controller.signal,
      credentials: 'same-origin',
    })
    if (!result.ok) throw new Error('map unavailable')
    land.value = (await result.json()) as string[]
  } catch {
    if (!controller.signal.aborted) landError.value = true
  }
}
function bound(x: number, y: number, width: number) {
  const w = Math.max(3, Math.min(1200, width)),
    h = w / 2
  viewport.value = {
    x: Math.max(0, Math.min(1200 - w, x)),
    y: Math.max(0, Math.min(600 - h, y)),
    width: w,
    height: h,
  }
}
function zoom(factor: number) {
  const v = viewport.value,
    width = Math.max(3, Math.min(1200, v.width * factor))
  bound(v.x + (v.width - width) / 2, v.y + (v.height - width / 2) / 2, width)
}
function fit() {
  const points = props.picker && current.value ? [current.value] : markers.value
  if (!points.length) {
    bound(0, 0, 1200)
    return
  }
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y)
  const width = Math.max(
    140,
    (Math.max(...xs) - Math.min(...xs)) * 1.4,
    (Math.max(...ys) - Math.min(...ys)) * 2.8,
  )
  bound(
    (Math.min(...xs) + Math.max(...xs)) / 2 - width / 2,
    (Math.min(...ys) + Math.max(...ys)) / 2 - width / 4,
    width,
  )
}
function move(dx: number, dy: number) {
  const v = viewport.value
  bound(v.x + (dx * v.width) / 6, v.y + (dy * v.height) / 6, v.width)
}
function key(event: KeyboardEvent) {
  const directions: Record<string, [number, number]> = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
  }
  if (directions[event.key]) {
    event.preventDefault()
    move(...directions[event.key]!)
  }
  if (event.key === '+' || event.key === '=') {
    event.preventDefault()
    zoom(0.5)
  }
  if (event.key === '-') {
    event.preventDefault()
    zoom(2)
  }
  if (event.key === 'Enter' && props.picker) {
    event.preventDefault()
    const v = viewport.value
    emit('pick', unprojectLocation(v.x + v.width / 2, v.y + v.height / 2))
  }
}
let drag: { id: number; x: number; y: number; vx: number; vy: number; moved: boolean } | undefined
function down(event: PointerEvent) {
  if (event.button !== 0 || (event.target as Element).closest('[data-map-marker]')) return
  const v = viewport.value
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY, vx: v.x, vy: v.y, moved: false }
  svg.value?.setPointerCapture(event.pointerId)
}
function pan(event: PointerEvent) {
  if (!drag || drag.id !== event.pointerId || !svg.value) return
  const dx = event.clientX - drag.x,
    dy = event.clientY - drag.y,
    box = svg.value.getBoundingClientRect()
  if (Math.abs(dx) + Math.abs(dy) > 5) drag.moved = true
  if (drag.moved)
    bound(
      drag.vx - (dx / box.width) * viewport.value.width,
      drag.vy - (dy / box.height) * viewport.value.height,
      viewport.value.width,
    )
}
function up(event: PointerEvent) {
  if (!drag || drag.id !== event.pointerId || !svg.value) return
  const didMove = drag.moved
  drag = undefined
  svg.value.releasePointerCapture(event.pointerId)
  if (!didMove && props.picker) {
    const box = svg.value.getBoundingClientRect(),
      v = viewport.value
    emit(
      'pick',
      unprojectLocation(
        v.x + ((event.clientX - box.left) / box.width) * v.width,
        v.y + ((event.clientY - box.top) / box.height) * v.height,
      ),
    )
  }
}
watch(() => props.groups?.map((g) => g.key).join('|'), fit, { immediate: true })
watch([() => props.latitude, () => props.longitude], () => {
  if (props.picker) fit()
})
onMounted(() => {
  void loadLand()
  void loadFootprintCities()
    .then((result) => {
      if (!controller.signal.aborted) cities.value = result
    })
    .catch(() => {})
  fit()
})
onBeforeUnmount(() => controller.abort())
</script>
<template>
  <div class="footprint-map" :class="{ 'footprint-map-picker': picker }">
    <svg
      ref="svg"
      :viewBox="`${viewport.x} ${viewport.y} ${viewport.width} ${viewport.height}`"
      preserveAspectRatio="none"
      tabindex="0"
      role="group"
      :aria-label="
        picker
          ? '选择足迹位置的地图，方向键移动，回车选择中心位置'
          : '圈子足迹地图，方向键移动，加减号缩放'
      "
      @keydown.self="key"
      @pointerdown="down"
      @pointermove="pan"
      @pointerup="up"
      @pointercancel="drag = undefined"
    >
      <rect x="0" y="0" width="1200" height="600" class="footprint-ocean" />
      <g aria-hidden="true" class="footprint-grid">
        <path
          v-for="x in meridians"
          :key="'x' + x"
          :d="`M${projectLocation(0, x).x},0V600`"
          vector-effect="non-scaling-stroke"
        />
        <path
          v-for="y in parallels"
          :key="'y' + y"
          :d="`M0,${projectLocation(y, 0).y}H1200`"
          vector-effect="non-scaling-stroke"
        />
      </g>
      <g aria-hidden="true" class="footprint-land">
        <path v-for="(path, i) in land" :key="i" :d="path" vector-effect="non-scaling-stroke" />
      </g>
      <g aria-hidden="true" class="footprint-city-labels">
        <g
          v-for="city in cityLabels"
          :key="city.name + city.x"
          :transform="`translate(${city.x},${city.y})`"
        >
          <circle :r="viewport.width / 450" />
          <text
            :x="viewport.width / 170"
            :y="viewport.width / 400"
            :font-size="viewport.width / 68"
            :stroke-width="viewport.width / 450"
          >
            {{ city.name }}
          </text>
        </g>
      </g>
      <g aria-hidden="true" class="footprint-route-line">
        <path
          v-for="(path, i) in routePaths"
          :key="i"
          :d="path"
          fill="none"
          vector-effect="non-scaling-stroke"
        />
      </g>
      <g
        v-for="marker in markers"
        :key="marker.key"
        data-map-marker
        role="button"
        tabindex="0"
        :aria-label="`${marker.label}，${marker.items.length} 次回忆`"
        :aria-pressed="marker.key === selected"
        :transform="`translate(${marker.x},${marker.y})`"
        class="footprint-marker"
        :class="{ selected: marker.key === selected }"
        @click.stop="emit('select', marker.key)"
        @keydown.enter.stop.prevent="emit('select', marker.key)"
        @keydown.space.stop.prevent="emit('select', marker.key)"
      >
        <circle :r="markerRadius * 1.7" fill="transparent" />
        <circle
          :r="markerRadius"
          class="footprint-marker-circle"
          vector-effect="non-scaling-stroke"
        />
        <text
          text-anchor="middle"
          dominant-baseline="central"
          :font-size="markerRadius * 1.05"
          class="footprint-marker-number"
        >
          {{ marker.items.length }}
        </text>
        <text
          class="footprint-place-label"
          text-anchor="middle"
          :y="markerRadius * 2.2"
          :font-size="markerRadius * 1.1"
          :stroke-width="markerRadius / 5"
        >
          {{ marker.label.length > 12 ? marker.label.slice(0, 12) + '…' : marker.label }}
        </text>
        <title>{{ marker.label }}</title>
      </g>
      <g v-if="route?.length" aria-hidden="true">
        <g
          v-for="(stop, i) in route"
          :key="stop.id"
          :transform="`translate(${projectLocation(stop.latitude, stop.longitude).x},${projectLocation(stop.latitude, stop.longitude).y})`"
        >
          <circle
            :r="markerRadius"
            class="footprint-route-stop"
            vector-effect="non-scaling-stroke"
          />
          <text
            text-anchor="middle"
            dominant-baseline="central"
            :font-size="markerRadius * 1.05"
            fill="white"
          >
            {{ i + 1 }}
          </text>
        </g>
      </g>
      <g
        v-if="picker && current"
        :transform="`translate(${current.x},${current.y})`"
        aria-hidden="true"
      >
        <circle :r="markerRadius * 2" class="footprint-picker-halo" />
        <circle
          :r="markerRadius * 0.7"
          class="footprint-route-stop"
          vector-effect="non-scaling-stroke"
        />
      </g>
    </svg>
    <div class="footprint-map-controls" aria-label="地图操作">
      <button
        type="button"
        aria-label="放大地图"
        :disabled="viewport.width <= 3"
        @click="zoom(0.5)"
      >
        <Plus :size="17" />
      </button>
      <button
        type="button"
        aria-label="缩小地图"
        :disabled="viewport.width >= 1200"
        @click="zoom(2)"
      >
        <Minus :size="17" />
      </button>
      <button type="button" aria-label="显示全部足迹" @click="fit"><Expand :size="17" /></button>
    </div>
    <span class="footprint-map-credit">Natural Earth · 海岸线示意</span>
    <span class="footprint-map-caption">{{
      picker ? '点击落点 · 拖动查看' : '点击地点，翻开我们的故事'
    }}</span>
    <button v-if="landError" type="button" class="footprint-map-retry" @click="loadLand">
      底图加载失败，点击重试
    </button>
  </div>
</template>
