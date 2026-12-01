<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import axios from 'axios'
import { ArrowRight, Footprints, LockKeyhole, MapPin, Plus, RefreshCw, Route } from '@lucide/vue'
import { useRouter } from 'vue-router'
import FootprintMap from './FootprintMap.vue'
import FootprintEditorModal from './FootprintEditorModal.vue'
import FootprintRouteEditor from './FootprintRouteEditor.vue'
import {
  footprintsApi,
  groupFootprints,
  locationKey,
  precisionLabels,
  type Footprint,
  type FootprintGroup,
  type FootprintRoute,
} from '../lib/footprints'
import { errorMessage } from '../lib/api'
import { useSpaceStore } from '../stores/space'
import { useConfirmationStore } from '../stores/confirmation'
import '../styles/footprints.css'
const props = defineProps<{ circleId: number; archived: boolean }>()
const space = useSpaceStore(),
  confirmation = useConfirmationStore(),
  router = useRouter()
const items = ref<Footprint[]>([]),
  routes = ref<FootprintRoute[]>([])
const loading = ref(false),
  error = ref(''),
  busy = ref(false),
  search = ref('')
const mode = ref<'places' | 'routes'>('places'),
  selectedKey = ref(''),
  routeId = ref<number>()
const editorOpen = ref(false),
  editing = ref<Footprint>(),
  seed = ref<FootprintGroup>(),
  routeOpen = ref(false),
  editingRoute = ref<FootprintRoute>()
const groups = computed(() => groupFootprints(items.value))
const filteredGroups = computed(() =>
  groups.value.filter(
    (g) =>
      !search.value.trim() ||
      `${g.label} ${g.items.map((p) => p.title).join(' ')}`.includes(search.value.trim()),
  ),
)
const selected = computed(() => groups.value.find((g) => g.key === selectedKey.value))
const currentRoute = computed(() => routes.value.find((r) => r.id === routeId.value))
const mapGroups = computed(() =>
  mode.value === 'routes' && currentRoute.value
    ? groupFootprints(currentRoute.value.stops)
    : filteredGroups.value,
)
const years = computed(
  () => new Set(items.value.map((p) => p.occurredOn?.slice(0, 4)).filter(Boolean)).size,
)
let serial = 0,
  controller: AbortController | undefined
async function load() {
  const request = ++serial,
    circleId = props.circleId
  controller?.abort()
  controller = new AbortController()
  loading.value = true
  error.value = ''
  try {
    const [places, trips] = await Promise.all([
      footprintsApi.list(circleId, controller.signal),
      footprintsApi.routes(circleId, controller.signal),
    ])
    if (request !== serial) return
    items.value = places.items
    routes.value = trips
    if (!groups.value.some((g) => g.key === selectedKey.value))
      selectedKey.value = groups.value[0]?.key ?? ''
    if (!trips.some((r) => r.id === routeId.value)) routeId.value = trips[0]?.id
  } catch (cause) {
    if (request !== serial) return
    items.value = []
    routes.value = []
    selectedKey.value = ''
    routeId.value = undefined
    error.value = errorMessage(cause)
    if (axios.isAxiosError(cause) && [401, 403, 404].includes(cause.response?.status ?? 0)) {
      editorOpen.value = false
      routeOpen.value = false
    }
  } finally {
    if (request === serial) loading.value = false
  }
}
watch(
  () => props.circleId,
  () => {
    items.value = []
    routes.value = []
    selectedKey.value = ''
    routeId.value = undefined
    editorOpen.value = false
    routeOpen.value = false
    search.value = ''
    void load()
  },
  { immediate: true },
)
watch(
  () => space.refreshKey,
  () => void load(),
)
watch(
  () => props.archived,
  (value) => {
    if (value) {
      editorOpen.value = false
      routeOpen.value = false
    }
  },
)
onBeforeUnmount(() => {
  serial++
  controller?.abort()
})
function create(place?: FootprintGroup) {
  editing.value = undefined
  seed.value = place
  editorOpen.value = true
}
function edit(item: Footprint) {
  editing.value = item
  seed.value = undefined
  editorOpen.value = true
}
function createRoute() {
  editingRoute.value = undefined
  routeOpen.value = true
}
function editRoute(item: FootprintRoute) {
  editingRoute.value = item
  routeOpen.value = true
}
async function saved(item: Footprint) {
  if (item.circleId !== props.circleId) return
  editorOpen.value = false
  selectedKey.value = locationKey(item)
  mode.value = 'places'
  await load()
  space.message('这次足迹已经留在地图上')
}
async function routeSaved(item: FootprintRoute) {
  if (item.circleId !== props.circleId) return
  routeOpen.value = false
  routeId.value = item.id
  mode.value = 'routes'
  await load()
  space.message('旅行路线已保存')
}
async function remove(item: Footprint) {
  const circleId = props.circleId
  if (
    busy.value ||
    !(await confirmation.ask({
      title: '删除这次足迹？',
      message: '包含这次足迹的旅行路线也会删除。关联的原始记录和聚会会保留。',
      confirmLabel: '删除足迹',
      tone: 'danger',
    }))
  )
    return
  if (circleId !== props.circleId) return
  busy.value = true
  error.value = ''
  try {
    await footprintsApi.remove(circleId, item.id, item.revision)
    if (circleId === props.circleId) await load()
  } catch (cause) {
    if (circleId === props.circleId) error.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}
async function removeRoute(item: FootprintRoute) {
  const circleId = props.circleId
  if (
    busy.value ||
    !(await confirmation.ask({
      title: '删除这条旅行路线？',
      message: '地图上的每次足迹仍会保留。',
      confirmLabel: '删除路线',
      tone: 'danger',
    }))
  )
    return
  if (circleId !== props.circleId) return
  busy.value = true
  error.value = ''
  try {
    await footprintsApi.removeRoute(circleId, item.id, item.revision)
    if (circleId === props.circleId) await load()
  } catch (cause) {
    if (circleId === props.circleId) error.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}
function selectPlace(key: string) {
  selectedKey.value = key
  mode.value = 'places'
}
</script>
<template>
  <section class="circle-footprints" aria-label="圈子足迹地图">
    <header class="footprint-heading">
      <div>
        <span class="footprint-eyebrow"
          ><Footprints :size="14" aria-hidden="true" /> OUR SHARED PLACES</span
        >
        <h2>我们一起，去过的地方</h2>
        <p>有些地方，因为一起去过，便有了特别的名字。</p>
      </div>
      <button
        v-if="!archived"
        type="button"
        class="button button-primary"
        :disabled="loading || !!error || items.length >= 500"
        @click="create()"
      >
        <Plus :size="16" />标记地点
      </button>
    </header>
    <div class="footprint-stats">
      <span
        ><strong>{{ groups.length }}</strong> 个地点</span
      ><span
        ><strong>{{ items.length }}</strong> 次足迹</span
      ><span
        ><strong>{{ routes.length }}</strong> 段旅程</span
      ><span v-if="years"
        ><strong>{{ years }}</strong> 个年份</span
      ><span class="footprint-private"><LockKeyhole :size="13" />仅圈友可见</span>
    </div>
    <p v-if="archived" class="footprint-archive-note">
      圈子已归档，足迹和路线仍可回看，编辑已暂停。
    </p>
    <div v-if="error" class="footprint-error">
      <p role="alert" class="error-text">{{ error }}</p>
      <button type="button" class="button" :disabled="loading" @click="load">重新加载足迹</button>
    </div>
    <p :aria-busy="loading" v-if="loading && !items.length" role="status" class="loading">正在展开我们的地图…</p>
    <template v-if="(!error && !loading) || items.length">
      <div class="footprint-map-frame">
        <FootprintMap
          :groups="mapGroups"
          :selected="selectedKey"
          :route="mode === 'routes' ? currentRoute?.stops : undefined"
          @select="selectPlace"
        />
        <div v-if="!items.length" class="footprint-map-empty">
          <MapPin :size="30" aria-hidden="true" /><strong>第一站，会是哪里？</strong
          ><span>标记一次旅行、一次聚会，或一条熟悉的街。</span
          ><button v-if="!archived" class="button" @click="create()">
            留下第一个地点<ArrowRight :size="15" />
          </button>
        </div>
      </div>
      <div class="footprint-toolbar">
        <div class="footprint-switch" role="group" aria-label="足迹回看方式">
          <button
            type="button"
            :aria-pressed="mode === 'places'"
            :class="{ selected: mode === 'places' }"
            @click="mode = 'places'"
          >
            <MapPin :size="15" />地点与回忆</button
          ><button
            type="button"
            :aria-pressed="mode === 'routes'"
            :class="{ selected: mode === 'routes' }"
            @click="mode = 'routes'"
          >
            <Route :size="15" />旅行路线
          </button>
        </div>
        <button
          type="button"
          class="icon-button"
          aria-label="刷新足迹地图"
          :disabled="loading"
          @click="load"
        >
          <RefreshCw :size="16" />
        </button>
      </div>
      <div v-if="mode === 'places' && items.length" class="footprint-browser">
        <aside class="footprint-places" aria-label="地点列表">
          <label class="sr-only" for="footprint-search">搜索地点与足迹</label
          ><input
            id="footprint-search"
            v-model="search"
            type="search"
            placeholder="找一个地点，翻一段回忆"
            maxlength="100"
          /><button
            v-for="group in filteredGroups"
            :key="group.key"
            type="button"
            :aria-pressed="group.key === selectedKey"
            :class="{ selected: group.key === selectedKey }"
            @click="selectedKey = group.key"
          >
            <MapPin :size="18" aria-hidden="true" /><span
              ><strong>{{ group.label }}</strong
              ><small
                >{{ precisionLabels[group.precision] }} · {{ group.items.length }} 次回忆</small
              ></span
            ><ArrowRight :size="14" aria-hidden="true" />
          </button>
          <p v-if="!filteredGroups.length" class="footprint-field-hint">
            没有找到这个地点，换个词试试。
          </p>
        </aside>
        <section v-if="selected" class="footprint-stories" aria-label="同地回忆">
          <header>
            <div>
              <span class="footprint-eyebrow">同一个地方，不同的我们</span>
              <h3>{{ selected.label }}</h3>
              <p>{{ selected.items.length }} 次足迹 · {{ precisionLabels[selected.precision] }}</p>
            </div>
            <button v-if="!archived" type="button" class="text-link" @click="create(selected)">
              <Plus :size="14" />再留一次足迹
            </button>
          </header>
          <ol class="footprint-story-list">
            <li v-for="item in selected.items" :key="item.id" :data-footprint-id="item.id">
              <time :datetime="item.occurredOn ?? undefined">{{
                item.occurredOn ? item.occurredOn.replaceAll('-', '.') : '日期未注明'
              }}</time>
              <h4>{{ item.title }}</h4>
              <p v-if="item.story" class="footprint-story-body">{{ item.story }}</p>
              <div class="footprint-story-links">
                <button v-if="item.post" type="button" @click="space.postId = item.post.id">
                  查看记录：{{ item.post.title }}<ArrowRight :size="13" /></button
                ><button
                  v-if="item.activity"
                  type="button"
                  @click="
                    router.push({
                      path: '/circles/' + circleId,
                      query: { tab: 'activities', activity: item.activity.id },
                    })
                  "
                >
                  查看聚会：{{ item.activity.title }}<ArrowRight :size="13" />
                </button>
              </div>
              <div v-if="item.canManage && !archived" class="footprint-manage">
                <button type="button" :disabled="busy" @click="edit(item)">编辑足迹</button
                ><button type="button" :disabled="busy" @click="remove(item)">删除足迹</button>
              </div>
            </li>
          </ol>
        </section>
      </div>
      <section v-if="mode === 'routes'" class="footprint-trips" aria-label="旅行路线">
        <header>
          <div>
            <h3>把一路的故事，串起来</h3>
            <p>从第一站到最后一站，再走一遍那次旅程。</p>
          </div>
          <button
            v-if="!archived"
            type="button"
            class="button"
            :disabled="items.length < 2"
            @click="createRoute"
          >
            <Plus :size="15" />整理一次旅行
          </button>
        </header>
        <p v-if="!routes.length" class="footprint-route-empty">
          {{
            items.length < 2
              ? '留下至少两次足迹，就可以整理一条旅行路线。'
              : '挑选去过的地方，按记忆中的顺序，整理第一段旅程。'
          }}
        </p>
        <div v-else class="footprint-route-browser">
          <div class="footprint-route-options">
            <button
              v-for="trip in routes"
              :key="trip.id"
              type="button"
              :aria-pressed="trip.id === routeId"
              :class="{ selected: trip.id === routeId }"
              @click="routeId = trip.id"
            >
              <Route :size="17" /><span
                ><strong>{{ trip.title }}</strong
                ><small>{{ trip.stops.length }} 站</small></span
              >
            </button>
          </div>
          <article v-if="currentRoute" class="footprint-route-detail">
            <h4>{{ currentRoute.title }}</h4>
            <p v-if="currentRoute.description">{{ currentRoute.description }}</p>
            <ol class="footprint-trip-stops">
              <li v-for="(stop, index) in currentRoute.stops" :key="stop.id">
                <span class="footprint-stop-number">{{ index + 1 }}</span
                ><button type="button" @click="selectPlace(locationKey(stop))">
                  <strong>{{ stop.label }}</strong
                  ><span>{{ stop.occurredOn ?? '日期未注明' }} · {{ stop.title }}</span>
                </button>
              </li>
            </ol>
            <p class="footprint-field-hint">地图连线表示回顾顺序，仅作行程示意。</p>
            <div v-if="currentRoute.canManage && !archived" class="footprint-manage">
              <button type="button" :disabled="busy" @click="editRoute(currentRoute)">
                编辑路线</button
              ><button type="button" :disabled="busy" @click="removeRoute(currentRoute)">
                删除路线
              </button>
            </div>
          </article>
        </div>
      </section>
    </template>
    <FootprintEditorModal
      :open="editorOpen"
      :circle-id="circleId"
      :item="editing"
      :place="seed"
      @close="editorOpen = false"
      @saved="saved"
    />
    <FootprintRouteEditor
      :open="routeOpen"
      :circle-id="circleId"
      :items="items"
      :item="editingRoute"
      @close="routeOpen = false"
      @saved="routeSaved"
    />
  </section>
</template>
