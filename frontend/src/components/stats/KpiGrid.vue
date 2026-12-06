<template>
  <div v-if="summary" class="kpi-grid">
    <div class="kpi-card">
      <div class="kpi-label">节点总数</div>
      <div class="kpi-value accent">{{ formatNumber(summary.total) }}</div>
      <div class="kpi-sub">覆盖 {{ formatNumber(summary.countryCount) }} 个国家 / 地区</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">平均响应</div>
      <div class="kpi-value" :class="latencyClass(summary.avgLatencyMs)">
        {{ formatLatency(summary.avgLatencyMs) }}
      </div>
      <div class="kpi-sub">中位 {{ formatLatency(summary.medianLatencyMs) }}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">平均存活时间</div>
      <div class="kpi-value mint">{{ formatDuration(summary.avgAliveSeconds) }}</div>
      <div class="kpi-sub">{{ formatNumber(summary.measuredCount) }} 个节点已检测</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">高匿节点占比</div>
      <div class="kpi-value purple">{{ formatPercent(summary.eliteRatio * 100) }}</div>
      <div class="kpi-sub">{{ formatNumber(summary.eliteCount) }} 个 elite 节点</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">快速节点</div>
      <div class="kpi-value amber">{{ formatNumber(summary.fastCount) }}</div>
      <div class="kpi-sub">响应时间 ≤ 100 ms</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Top 国家</div>
      <div class="kpi-value" style="font-size: 16px">
        {{ topCountryLabel }}
      </div>
      <div class="kpi-sub">{{ topCountrySub }}</div>
    </div>
  </div>

  <div v-else class="kpi-grid">
    <div v-for="index in 6" :key="index" class="kpi-skeleton"></div>
  </div>
</template>

<script setup>
import { computed } from 'vue'

import {
  formatDuration,
  formatLatency,
  formatNumber,
  formatPercent,
  latencyClass,
  flagEmoji,
} from '@/utils/format'

const props = defineProps({
  summary: { type: Object, default: null },
})

const topCountry = computed(() => props.summary?.countries?.[0] || null)

const topCountryLabel = computed(() => {
  if (!topCountry.value) {
    return '--'
  }
  return `${flagEmoji(topCountry.value.code)} ${topCountry.value.name}`
})

const topCountrySub = computed(() => {
  if (!topCountry.value) {
    return '暂无国家数据'
  }
  return `${formatNumber(topCountry.value.count)} 个节点 · 平均 ${formatLatency(topCountry.value.avgLatencyMs)}`
})
</script>
