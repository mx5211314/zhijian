<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import BaseModal from './BaseModal.vue'
import { useSaveState } from '../composables/use-save-state'
import SaveFeedback from './SaveFeedback.vue'
import FootprintMap from './FootprintMap.vue'
import FootprintCitySearch from './FootprintCitySearch.vue'
import type { FootprintCity } from '../lib/footprint-cities'
import FootprintReferencePicker from './FootprintReferencePicker.vue'
import { errorMessage } from '../lib/api'
import { randomUuid } from '../lib/crypto'
import {
  approximateCoordinate,
  footprintsApi,
  precisionHints,
  precisionLabels,
  type Footprint,
  type FootprintGroup,
  type FootprintInput,
  type FootprintReference,
  type LocationPrecision,
} from '../lib/footprints'
const props = defineProps<{
  open: boolean
  circleId: number
  item?: Footprint
  place?: FootprintGroup
}>()
const emit = defineEmits<{ close: []; saved: [item: Footprint] }>()
const form = reactive({
  title: '',
  story: '',
  label: '',
  precision: 'CITY' as LocationPrecision,
  latitude: '',
  longitude: '',
  occurredOn: '',
})
const post = ref<FootprintReference | null>(null),
  activity = ref<FootprintReference | null>(null)
const busy = ref(false),
  error = ref('')
let previousContent = '',
  requestKey = ''
const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date())
const latitude = computed(() =>
    String(form.latitude).trim() === '' ? undefined : Number(form.latitude),
  ),
  longitude = computed(() =>
    String(form.longitude).trim() === '' ? undefined : Number(form.longitude),
  )
const preview = computed(() =>
  latitude.value !== undefined &&
  longitude.value !== undefined &&
  Number.isFinite(latitude.value) &&
  Number.isFinite(longitude.value)
    ? `${approximateCoordinate(latitude.value, form.precision)}，${approximateCoordinate(longitude.value, form.precision)}`
    : '',
)
watch(
  () => props.open,
  (open) => {
    if (!open) return
    const row = props.item,
      place = props.place
    Object.assign(form, {
      title: row?.title ?? '',
      story: row?.story ?? '',
      label: row?.label ?? place?.label ?? '',
      precision: row?.precision ?? place?.precision ?? 'CITY',
      latitude: row ? String(row.latitude) : place ? String(place.latitude) : '',
      longitude: row ? String(row.longitude) : place ? String(place.longitude) : '',
      occurredOn: row?.occurredOn ?? '',
    })
    post.value = row?.post ?? null
    activity.value = row?.activity ?? null
    error.value = ''
    previousContent = ''
    requestKey = ''
  },
  { immediate: true },
)
function pick(point: { latitude: number; longitude: number }) {
  form.latitude = String(approximateCoordinate(point.latitude, form.precision))
  form.longitude = String(approximateCoordinate(point.longitude, form.precision))
}
function pickCity(city: FootprintCity) {
  form.label = city[0]
  pick({ latitude: city[2], longitude: city[3] })
}
async function save() {
  if (busy.value) return
  if (!form.title.trim() || !form.label.trim()) {
    error.value = '请填写足迹标题和地点名称'
    return
  }
  if (
    latitude.value === undefined ||
    longitude.value === undefined ||
    !Number.isFinite(latitude.value) ||
    !Number.isFinite(longitude.value) ||
    Math.abs(latitude.value) > 90 ||
    Math.abs(longitude.value) > 180
  ) {
    error.value = '请在地图上选择位置，或填写有效的经纬度'
    return
  }
  const content: FootprintInput = {
    title: form.title.trim(),
    story: form.story.trim(),
    label: form.label.trim(),
    precision: form.precision,
    latitude: approximateCoordinate(latitude.value, form.precision),
    longitude: approximateCoordinate(longitude.value, form.precision),
    occurredOn: form.occurredOn || null,
    postId: post.value?.id ?? null,
    activityId: activity.value?.id ?? null,
  }
  const serialized = JSON.stringify(content)
  if (previousContent !== serialized) {
    requestKey = randomUuid()
    previousContent = serialized
  }
  const circleId = props.circleId
  if (!saveState.start()) return
  busy.value = true
  error.value = ''
  try {
    const result = props.item
      ? await footprintsApi.edit(circleId, props.item.id, content, props.item.revision)
      : await footprintsApi.create(circleId, content, requestKey)
    if (props.open && circleId === props.circleId) { saveState.succeed(); emit('saved', result) }
  } catch (cause) {
    if (props.open && circleId === props.circleId) { saveState.fail(cause); error.value = errorMessage(cause) }
  } finally {
    busy.value = false
  }
}
const saveState = useSaveState({ snapshot: () => JSON.stringify([form, post.value?.id, activity.value?.id]),
  active: () => props.open, identity: () => props.circleId + ':' + props.item?.id, busy, retry: save })
async function close() { if (await saveState.confirmClose()) emit('close') }
</script>
<template>
  <BaseModal
    mobile-full-screen
    :open="open"
    :title="item ? '编辑这次足迹' : '留下一次足迹'"
    :busy="busy"
    wide
    @close="close"
  >
    <form :aria-busy="busy" class="footprint-editor" @submit.prevent="save">
      <p class="footprint-form-intro">把一起去过的地方，留在我们的地图上。</p>
      <fieldset :disabled="busy" class="footprint-fields">
        <label
          >足迹标题<input
            v-model="form.title"
            required
            maxlength="100"
            placeholder="例如：在西湖边走了一整个下午"
        /></label>
        <div class="footprint-form-row">
          <label
            >地点名称<input
              v-model="form.label"
              required
              maxlength="120"
              :placeholder="
                form.precision === 'CITY'
                  ? '例如：杭州'
                  : form.precision === 'AREA'
                    ? '例如：西湖区'
                    : '例如：柳浪闻莺'
              "
          /></label>
          <label
            >发生日期 <span class="footprint-optional">选填</span
            ><input v-model="form.occurredOn" type="date" min="1000-01-01" :max="today"
          /></label>
        </div>
        <fieldset class="footprint-precision">
          <legend>地点精度</legend>
          <label
            v-for="(name, key) in precisionLabels"
            :key="key"
            :class="{ selected: form.precision === key }"
            ><input
              v-model="form.precision"
              type="radio"
              :value="key"
              name="footprint-precision"
            />{{ name }}</label
          >
        </fieldset>
        <p class="footprint-field-hint">{{ precisionHints[form.precision] }}</p>
        <FootprintCitySearch :disabled="busy" @pick="pickCity" />
        <FootprintMap picker :latitude="latitude" :longitude="longitude" @pick="pick" />
        <div class="footprint-form-row">
          <label
            >纬度<input
              v-model="form.latitude"
              type="number"
              inputmode="decimal"
              min="-90"
              max="90"
              step="any"
              required
              placeholder="-90 到 90"
          /></label>
          <label
            >经度<input
              v-model="form.longitude"
              type="number"
              inputmode="decimal"
              min="-180"
              max="180"
              step="any"
              required
              placeholder="-180 到 180"
          /></label>
        </div>
        <p class="footprint-field-hint" aria-live="polite">
          {{
            preview
              ? '将保存的位置（纬度，经度）：' + preview
              : '点击地图选择位置，也可以手动填写坐标。'
          }}
          坐标使用 WGS84。
        </p>
        <label
          >这次的故事 <span class="footprint-optional">选填</span
          ><textarea
            v-model="form.story"
            maxlength="2000"
            rows="3"
            placeholder="那天发生了什么，有什么还想记得？"
          />
        </label>
        <FootprintReferencePicker
          v-model="post"
          :circle-id="circleId"
          kind="post"
          :disabled="busy"
        />
        <FootprintReferencePicker
          v-model="activity"
          :circle-id="circleId"
          kind="activity"
          :disabled="busy"
        />
      </fieldset>
      <SaveFeedback :state="saveState" />
      <p v-if="error" role="alert" class="error-text">{{ error }}</p>
      <div class="modal-footer">
        <span class="footprint-field-hint">仅当前圈友可见</span
        ><button type="submit" class="button button-primary" :disabled="busy">
          {{ saveState.label(item ? '保存足迹修改' : '保存足迹') }}
        </button>
      </div>
    </form>
  </BaseModal>
</template>
