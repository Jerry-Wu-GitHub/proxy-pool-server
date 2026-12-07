<template>
  <section class="panel globe-panel">
    <div v-if="loading" class="panel-loading-bar"></div>
    <div class="globe-header">
      <div class="globe-heading">
        <h2>全球节点分布</h2>
      </div>
    </div>

    <div ref="stage" class="globe-stage">
      <div ref="container" class="globe-container"></div>

      <div class="globe-overlay">
        <div class="globe-legend">
          <div class="legend-title">RESPONSE TIME</div>
          <div class="legend-scale">
            <div class="legend-gradient" :style="{ background: gradientCss }"></div>
            <div class="legend-ticks">
              <span>&gt; 6300ms</span>
              <span>3150ms</span>
              <span>0</span>
            </div>
          </div>
        </div>
      </div>

      <div class="globe-corner">
        覆盖 {{ countryCount }} 个国家 · {{ proxyCount }} 个节点
      </div>

      <div v-if="webglError" class="globe-empty">
        <span>当前浏览器无法启用 WebGL，三维地球不可用</span>
      </div>
      <div v-else-if="!loading && proxyCount === 0" class="globe-empty">
        <span class="pulse-ring"></span>
        <span>当前筛选条件下没有可定位的节点</span>
      </div>

      <div
        class="globe-tooltip"
        :class="{ visible: Boolean(hovered) }"
        :style="tooltipStyle"
      >
        <template v-if="hovered">
          <div class="tooltip-title">
            <span>{{ flagEmoji(hovered.countryCode) }}</span>
            <span>{{ hovered.countryName }}</span>
            <span v-if="hovered.count > 1" class="tooltip-badge">
              ×{{ hovered.count }}
            </span>
          </div>
          <div
            v-for="row in tooltipRows"
            :key="row.label"
            class="tooltip-row"
          >
            <span>{{ row.label }}</span>
            <strong :class="row.className">{{ row.value }}</strong>
          </div>
          <div v-if="hovered.count > 1" class="tooltip-cluster">
            该光点由 {{ hovered.count }} 个同国家节点聚合而成，延迟取平均值。
          </div>
        </template>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { GlobeEngine } from '@/three/globeEngine'
import { latencyGradientCss } from '@/utils/latencyColor'
import {
  anonymityLabel,
  flagEmoji,
  formatDuration,
  formatLatency,
  protocolLabel,
} from '@/utils/format'

const props = defineProps({
  proxies: { type: Array, default: () => [] },
  total: { type: Number, default: 0 },
  loading: { type: Boolean, default: false },
})

const stage = ref(null)
const container = ref(null)
const hovered = ref(null)
const tooltipPosition = ref({ x: 0, y: 0 })
const webglError = ref(false)
const engine = ref(null)
const gradientCss = latencyGradientCss()

const proxyCount = computed(() => props.total || props.proxies.length)

const countryCount = computed(() => {
  const codes = new Set()
  ;(props.proxies || []).forEach(proxy => {
    const code = proxy?.metadata?.countryCode
    if (code) {
      codes.add(code)
    }
  })
  return codes.size
})

const tooltipStyle = computed(() => ({
  left: `${tooltipPosition.value.x}px`,
  top: `${tooltipPosition.value.y}px`,
}))

const tooltipRows = computed(() => {
  const cluster = hovered.value
  if (!cluster) {
    return []
  }
  if (cluster.count === 1) {
    const proxy = cluster.proxies[0] || {}
    const status = proxy.status || {}
    const metadata = proxy.metadata || {}
    return [
      { label: '端点', value: `${proxy.host}:${proxy.port}` },
      { label: '协议', value: protocolLabel(proxy.scheme) },
      {
        label: '响应时间',
        value: formatLatency(status.responseTimeMs),
        className: latencyClass(status.responseTimeMs),
      },
      { label: '匿名级别', value: anonymityLabel(status.anonymityLevel) },
      {
        label: '存活时间',
        value: formatDuration(cluster.averageAliveSeconds),
      },
      { label: '城市', value: metadata.city || '--' },
      { label: '运营商', value: metadata.isp || metadata.carrier || '--' },
    ]
  }

  const first = cluster.proxies[0] || {}
  const protocols = new Set(
    cluster.proxies.map(proxy => protocolLabel(proxy.scheme)),
  )
  return [
    { label: '聚合节点', value: `${cluster.count} 个` },
    {
      label: '平均延迟',
      value: formatLatency(cluster.averageLatency),
      className: latencyClass(cluster.averageLatency),
    },
    {
      label: '延迟范围',
      value:
        cluster.latencyMin === null
          ? '--'
          : `${Math.round(cluster.latencyMin)} – ${Math.round(cluster.latencyMax)} ms`,
    },
    {
      label: '平均存活时间',
      value: formatDuration(cluster.averageAliveSeconds),
    },
    {
      label: '协议',
      value: protocols.size > 1 ? '多协议' : [...protocols][0] || '--',
    },
    { label: '代表节点', value: `${first.host || '--'}:${first.port || '--'}` },
  ]
})

function latencyClass(value) {
  if (value === null || value === undefined) {
    return 'text-muted'
  }
  if (Number(value) <= 100) {
    return 'text-mint'
  }
  if (Number(value) <= 300) {
    return 'text-amber'
  }
  return 'text-danger'
}

function handleHover(cluster, position) {
  if (!cluster) {
    hovered.value = null
    return
  }
  hovered.value = cluster
  const stageWidth = stage.value?.clientWidth || 600
  const stageHeight = stage.value?.clientHeight || 400
  const x = Math.max(8, Math.min(position.x + 16, stageWidth - 244))
  const y = Math.max(8, Math.min(position.y + 16, stageHeight - 200))
  tooltipPosition.value = { x, y }
}

onMounted(() => {
  try {
    engine.value = new GlobeEngine(container.value)
    engine.value.onHover(handleHover)
    engine.value.setProxies(props.proxies)
  } catch (error) {
    console.error('三维地球初始化失败:', error)
    webglError.value = true
  }
})

watch(
  () => props.proxies,
  proxies => {
    engine.value?.setProxies(proxies)
  },
)

onBeforeUnmount(() => {
  engine.value?.dispose()
  engine.value = null
})
</script>
