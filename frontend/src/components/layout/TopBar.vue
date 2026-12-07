<template>
  <header class="topbar">
    <div class="brand">
      <div class="brand-mark"></div>
      <div class="brand-text">
        <h1>GLOBAL PROXY INTELLIGENCE</h1>
        <span>全球代理节点智能驾驶舱</span>
      </div>
    </div>

    <div class="topbar-filters">
      <FilterDropdown
        v-model="schemeModel"
        label="协议"
        all-label="全部协议"
        :options="protocolOptions"
      />
      <select
        class="latency-select"
        :value="latencyValue"
        aria-label="响应时间筛选"
        @change="handleLatencyChange"
      >
        <option v-for="preset in latencyPresets" :key="preset.value" :value="preset.value">
          {{ preset.label }}
        </option>
      </select>
      <select
        class="latency-select"
        :value="aliveValue"
        aria-label="存活时间筛选"
        @change="handleAliveChange"
      >
        <option v-for="preset in alivePresets" :key="preset.value" :value="preset.value">
          {{ preset.label }}
        </option>
      </select>
      <FilterDropdown
        v-model="anonymityModel"
        label="匿名"
        all-label="全部级别"
        :options="anonymityOptions"
      />
      <FilterDropdown
        v-model="countryModel"
        label="国家"
        all-label="全部国家"
        :options="countrySelectOptions"
      />
      <button
        v-if="activeFilterCount > 0"
        class="filter-reset"
        type="button"
        @click="resetFilters"
      >
        重置筛选
      </button>
    </div>

    <div class="topbar-right">
      <div
        class="status-pill"
        :class="{ 'is-loading': loading, 'is-error': Boolean(error) }"
      >
        <span class="status-dot"></span>
        <span>{{ statusText }}</span>
      </div>
      <div class="topbar-meta">
        {{ totalLabel }} · {{ updatedLabel }}
      </div>
      <button
        class="refresh-button"
        :class="{ 'is-loading': syncing }"
        type="button"
        :disabled="syncing || loading"
        @click="emit('refresh')"
      >
        <span class="refresh-icon">⟳</span>
        <span>{{ syncing ? '同步中…' : '同步数据' }}</span>
      </button>
    </div>
  </header>
</template>

<script setup>
import { computed } from 'vue'

import FilterDropdown from '@/components/filter/FilterDropdown.vue'
import { formatClock, formatNumber, flagEmoji } from '@/utils/format'
import {
  ALIVE_PRESETS,
  ANONYMITY_OPTIONS,
  LATENCY_PRESETS,
  PROTOCOL_OPTIONS,
  alivePresetValue,
  applyAlivePreset,
  applyLatencyPreset,
  countActiveFilters,
  createFilters,
  latencyPresetValue,
} from '@/utils/filters'

const props = defineProps({
  filters: { type: Object, required: true },
  countryOptions: { type: Array, default: () => [] },
  total: { type: Number, default: 0 },
  loading: { type: Boolean, default: false },
  syncing: { type: Boolean, default: false },
  error: { type: String, default: '' },
  lastUpdated: { type: Number, default: 0 },
})

const emit = defineEmits(['update:filters', 'refresh'])

const protocolOptions = PROTOCOL_OPTIONS
const anonymityOptions = ANONYMITY_OPTIONS
const latencyPresets = LATENCY_PRESETS
const alivePresets = ALIVE_PRESETS

const activeFilterCount = computed(() => countActiveFilters(props.filters))
const latencyValue = computed(() => latencyPresetValue(props.filters))
const aliveValue = computed(() => alivePresetValue(props.filters))
const totalLabel = computed(() => `${formatNumber(props.total)} 个节点`)
const updatedLabel = computed(() =>
  props.lastUpdated ? `同步于 ${formatClock(props.lastUpdated)}` : '等待数据',
)

const statusText = computed(() => {
  if (props.error) {
    return '数据异常'
  }
  if (props.loading) {
    return '数据同步中'
  }
  return '数据在线'
})

const countrySelectOptions = computed(() =>
  (props.countryOptions || []).map(item => ({
    value: item.code,
    label: `${flagEmoji(item.code)} ${item.name}`,
    count: item.count,
  })),
)

function updateFilters(partial) {
  emit('update:filters', { ...props.filters, ...partial })
}

const schemeModel = computed({
  get: () => props.filters.schemes || [],
  set: value => updateFilters({ schemes: value }),
})

const anonymityModel = computed({
  get: () => props.filters.anonymityLevels || [],
  set: value => updateFilters({ anonymityLevels: value }),
})

const countryModel = computed({
  get: () => props.filters.countryCodes || [],
  set: value => updateFilters({ countryCodes: value }),
})

function handleLatencyChange(event) {
  emit('update:filters', applyLatencyPreset(props.filters, event.target.value))
}

function handleAliveChange(event) {
  emit('update:filters', applyAlivePreset(props.filters, event.target.value))
}

function resetFilters() {
  emit('update:filters', createFilters())
}
</script>
