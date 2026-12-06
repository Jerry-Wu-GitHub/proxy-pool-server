<template>
  <div ref="container" class="echart-root"></div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as echarts from 'echarts/core'
import { BarChart, PieChart } from 'echarts/charts'
import {
  AxisPointerComponent,
  GraphicComponent,
  GridComponent,
  LegendScrollComponent,
  TooltipComponent,
} from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'

echarts.use([
  BarChart,
  PieChart,
  AxisPointerComponent,
  GraphicComponent,
  GridComponent,
  LegendScrollComponent,
  TooltipComponent,
  CanvasRenderer,
])

const props = defineProps({
  option: { type: Object, default: null },
})

const container = ref(null)
let chart = null
let observer = null

onMounted(() => {
  if (!container.value) {
    return
  }
  chart = echarts.init(container.value, null, { renderer: 'canvas' })
  if (props.option) {
    chart.setOption(props.option, true)
  }
  observer = new ResizeObserver(() => {
    chart?.resize()
  })
  observer.observe(container.value)
})

watch(
  () => props.option,
  option => {
    if (chart && option) {
      chart.setOption(option, true)
    }
  },
  { deep: true },
)

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
  chart?.dispose()
  chart = null
})
</script>
