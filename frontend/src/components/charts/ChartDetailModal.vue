<template>
  <BaseModal
    :open="open"
    title="图表详情"
    subtitle="独立筛选，不影响全局数据大屏"
    @close="emit('close')"
  >
    <div class="modal-filters">
      <span class="modal-filter-label">本地筛选</span>

      <button
        v-for="option in protocolOptions"
        :key="option.value"
        class="modal-filter-chip"
        :class="{ active: localFilters.schemes.includes(option.value) }"
        type="button"
        @click="toggleArray('schemes', option.value)"
      >
        {{ option.label }}
      </button>

      <select
        class="modal-select"
        :value="latencyValue"
        @change="handleLatencyChange"
      >
        <option v-for="preset in latencyPresets" :key="preset.value" :value="preset.value">
          {{ preset.label }}
        </option>
      </select>

      <select
        class="modal-select"
        :value="aliveValue"
        @change="handleAliveChange"
      >
        <option v-for="preset in alivePresets" :key="preset.value" :value="preset.value">
          {{ preset.label }}
        </option>
      </select>

      <button
        v-for="option in anonymityOptions"
        :key="option.value"
        class="modal-filter-chip"
        :class="{ active: localFilters.anonymityLevels.includes(option.value) }"
        type="button"
        @click="toggleArray('anonymityLevels', option.value)"
      >
        {{ option.label }}
      </button>

      <select v-model="countryModel" class="modal-select">
        <option value="">全部国家 / 地区</option>
        <option v-for="country in countryOptions" :key="country.code" :value="country.code">
          {{ flagEmoji(country.code) }} {{ country.name }}（{{ country.count }}）
        </option>
      </select>

      <button class="modal-filter-chip" type="button" @click="resetLocalFilters">重置</button>

      <span class="modal-filter-label" style="margin-left: auto">
        {{ localSummary.total }} / {{ proxies.length }} 节点
      </span>
    </div>

    <div class="modal-tabs">
      <button
        v-for="tab in allTabs"
        :key="tab.value"
        class="modal-tab"
        :class="{ active: activeChart === tab.value }"
        type="button"
        @click="activeChart = tab.value"
      >
        {{ tab.label }}
      </button>
      <span style="flex: 1"></span>
      <template v-if="activeChart === 'country'">
        <span class="modal-filter-label">Top K</span>
        <input v-model.number="topK" class="modal-input" type="number" min="3" max="24" />
      </template>
    </div>

    <div v-if="activeChart !== 'heatmap'" class="modal-chart-area">
      <EChart v-if="localSummary.total > 0" :option="chartOption" class="modal-chart" />
      <div v-else class="chart-empty">当前本地筛选下暂无数据</div>
      <div class="modal-chart-meta">
        {{ chartMeta }}
      </div>
    </div>

    <div v-else class="modal-chart-area" style="overflow: auto">
      <div class="heatmap-layout">
        <div class="heatmap-controls">
          <div class="heatmap-control">
            <span>X 轴</span>
            <select v-model="xDimension" class="modal-select">
              <option v-for="dimension in dimensions" :key="dimension.value" :value="dimension.value">
                {{ dimension.label }}
              </option>
            </select>
          </div>
          <div class="heatmap-control">
            <span>Z 轴</span>
            <select v-model="zDimension" class="modal-select">
              <option v-for="dimension in dimensions" :key="dimension.value" :value="dimension.value">
                {{ dimension.label }}
              </option>
            </select>
          </div>
          <div class="heatmap-control">
            <span>高度</span>
            <select v-model="metric" class="modal-select">
              <option v-for="item in metrics" :key="item.value" :value="item.value">
                {{ item.label }}
              </option>
            </select>
          </div>
          <span class="modal-filter-label">高度越高颜色越深 · 拖动旋转 / 滚轮缩放</span>
        </div>

        <div class="axis-order-editors">
          <AxisOrderEditor
            v-if="xDimension !== 'latency' && xDimension !== 'alive'"
            :title="`X 轴 · ${dimensionLabel(xDimension)}`"
            :labels="heatmapData.xLabels"
            @reorder="reorderAxis(xDimension, $event)"
          />
          <AxisOrderEditor
            v-if="zDimension !== 'latency' && zDimension !== 'alive'"
            :title="`Z 轴 · ${dimensionLabel(zDimension)}`"
            :labels="heatmapData.zLabels"
            @reorder="reorderAxis(zDimension, $event)"
          />
        </div>

        <Heatmap3D :data="heatmapData" />
      </div>
    </div>
  </BaseModal>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'

import BaseModal from '@/components/common/BaseModal.vue'
import AxisOrderEditor from '@/components/charts/AxisOrderEditor.vue'
import EChart from '@/components/charts/EChart.vue'
import Heatmap3D from '@/components/charts/Heatmap3D.vue'
import { buildChartOption, CHART_TABS } from '@/utils/chartOptions'
import {
  ALIVE_PRESETS,
  ANONYMITY_OPTIONS,
  LATENCY_PRESETS,
  PROTOCOL_OPTIONS,
  alivePresetValue,
  applyAlivePreset,
  applyLatencyPreset,
  createFilters,
  filterProxies,
  latencyPresetValue,
} from '@/utils/filters'
import { flagEmoji } from '@/utils/format'
import { computeSummary } from '@/utils/stats'
import {
  HEATMAP_DIMENSIONS,
  HEATMAP_METRICS,
  buildDimensionCategories,
  buildHeatmapData,
  dimensionLabel,
} from '@/utils/heatmapData'

const props = defineProps({
  open: { type: Boolean, default: false },
  chartType: { type: String, default: 'protocol' },
  proxies: { type: Array, default: () => [] },
})

const emit = defineEmits(['close'])

const protocolOptions = PROTOCOL_OPTIONS
const anonymityOptions = ANONYMITY_OPTIONS
const latencyPresets = LATENCY_PRESETS
const alivePresets = ALIVE_PRESETS
const dimensions = HEATMAP_DIMENSIONS
const metrics = HEATMAP_METRICS
const allTabs = [...CHART_TABS, { value: 'heatmap', label: '三维热力图' }]

const activeChart = ref(props.chartType || 'protocol')
const topK = ref(8)
const localFilters = reactive(createFilters())
const xDimension = ref('protocol')
const zDimension = ref('anonymity')
const metric = ref('count')
const axisOrders = reactive({ protocol: [], anonymity: [], country: [] })

watch(
  () => props.chartType,
  value => {
    if (value && value !== 'heatmap') {
      activeChart.value = value
    }
  },
)

watch(
  () => xDimension.value,
  value => {
    if (value === zDimension.value) {
      zDimension.value = dimensions.find(item => item.value !== value)?.value || 'country'
    }
  },
)

watch(
  () => zDimension.value,
  value => {
    if (value === xDimension.value) {
      xDimension.value = dimensions.find(item => item.value !== value)?.value || 'protocol'
    }
  },
)

const latencyValue = computed(() => latencyPresetValue(localFilters))
const aliveValue = computed(() => alivePresetValue(localFilters))
const countryOptions = computed(() => buildCountryOptions(props.proxies))

const countryModel = computed({
  get: () => localFilters.countryCodes[0] || '',
  set: value => {
    localFilters.countryCodes = value ? [value] : []
  },
})

const filteredProxies = computed(() => filterProxies(props.proxies, localFilters))
const localSummary = computed(() => computeSummary(filteredProxies.value))

const chartOption = computed(() =>
  buildChartOption(activeChart.value, localSummary.value, topK.value),
)

const chartMeta = computed(() => {
  const summary = localSummary.value
  const parts = [
    `节点 ${summary.total}`,
    `国家 ${summary.countryCount}`,
    `平均延迟 ${summary.avgLatencyMs === null ? '--' : `${summary.avgLatencyMs.toFixed(0)} ms`}`,
    `高匿占比 ${(summary.eliteRatio * 100).toFixed(1)}%`,
  ]
  return parts.join(' · ')
})

function buildCountryOptions(proxies) {
  const seen = new Map()
  ;(proxies || []).forEach(proxy => {
    const code = proxy?.metadata?.countryCode || proxy?.metadata?.country
    if (!code) {
      return
    }
    const entry = seen.get(code) || {
      code,
      name: proxy?.metadata?.country || code,
      count: 0,
    }
    entry.count += 1
    seen.set(code, entry)
  })
  return [...seen.values()].sort((left, right) => right.count - left.count)
}

function toggleArray(key, value) {
  const set = new Set(localFilters[key])
  if (set.has(value)) {
    set.delete(value)
  } else {
    set.add(value)
  }
  localFilters[key] = [...set]
}

function handleLatencyChange(event) {
  const next = applyLatencyPreset(localFilters, event.target.value)
  localFilters.minResponseTimeMs = next.minResponseTimeMs
  localFilters.maxResponseTimeMs = next.maxResponseTimeMs
}

function handleAliveChange(event) {
  const next = applyAlivePreset(localFilters, event.target.value)
  localFilters.minAliveSeconds = next.minAliveSeconds
  localFilters.maxAliveSeconds = next.maxAliveSeconds
}

function resetLocalFilters() {
  Object.assign(localFilters, createFilters())
}

function reorderAxis(dimension, labels) {
  if (dimension in axisOrders) {
    axisOrders[dimension] = labels
  }
}

const xOrder = computed(() => axisOrders[xDimension.value] || [])
const zOrder = computed(() => axisOrders[zDimension.value] || [])

const heatmapData = computed(() =>
  buildHeatmapData(
    filteredProxies.value,
    xDimension.value,
    zDimension.value,
    metric.value,
    xOrder.value,
    zOrder.value,
  ),
)

function syncAxisOrders() {
  ;['protocol', 'anonymity', 'country'].forEach(dimension => {
    const categories = buildDimensionCategories(filteredProxies.value, dimension)
    const current = axisOrders[dimension] || []
    const retained = current.filter(label => categories.includes(label))
    categories.forEach(label => {
      if (!retained.includes(label)) {
        retained.push(label)
      }
    })
    axisOrders[dimension] = retained
  })
}

watch(filteredProxies, syncAxisOrders, { immediate: true })
</script>
