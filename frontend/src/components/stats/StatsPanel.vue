<template>
  <section class="panel stats-panel">
    <div v-if="loading" class="panel-loading-bar"></div>
    <div class="panel-heading">
      <div class="heading-left">
        <span>总体数据统计</span>
      </div>
      <span class="panel-note">{{ note }}</span>
    </div>

    <KpiGrid :summary="summary" />

    <div class="chart-block">
      <div class="chart-tabs">
        <div class="chart-tab-list">
          <button
            v-for="tab in chartTabs"
            :key="tab.value"
            class="chart-tab"
            :class="{ active: activeTab === tab.value }"
            type="button"
            @click="activeTab = tab.value"
          >
            {{ tab.label }}
          </button>
        </div>
        <button
          class="expand-button"
          type="button"
          title="展开详细图表"
          @click="expandOpen = true"
        >
          ⛶
        </button>
      </div>

      <EChart v-if="summary && summary.total > 0" :option="chartOption" class="chart-canvas" />
      <div v-else class="chart-empty">
        <span>{{ loading ? '正在同步代理数据…' : '当前筛选条件下暂无数据' }}</span>
      </div>
    </div>

    <ChartDetailModal
      v-if="expandOpen"
      :open="true"
      :chart-type="activeTab"
      :proxies="proxies"
      @close="expandOpen = false"
    />
  </section>
</template>

<script setup>
import { computed, ref } from 'vue'

import ChartDetailModal from '@/components/charts/ChartDetailModal.vue'
import EChart from '@/components/charts/EChart.vue'
import KpiGrid from '@/components/stats/KpiGrid.vue'
import { buildChartOption, CHART_TABS } from '@/utils/chartOptions'

const props = defineProps({
  summary: { type: Object, default: null },
  proxies: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
})

const chartTabs = CHART_TABS
const activeTab = ref('protocol')
const expandOpen = ref(false)

const note = computed(() => {
  if (!props.summary || props.summary.total === 0) {
    return '等待数据'
  }
  return `筛选结果 · ${props.summary.total} 节点`
})

const chartOption = computed(() => {
  if (!props.summary) {
    return {}
  }
  return buildChartOption(activeTab.value, props.summary, 8)
})
</script>
