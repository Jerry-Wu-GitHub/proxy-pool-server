/**
 * ECharts 配置生成。
 *
 * 所有图表共用深色科技风主题，并提供悬停强调与占比信息。
 */

import { anonymityLabel, flagEmoji, formatLatency, formatNumber, formatPercent, protocolLabel } from './format'
import { latencyColor } from './latencyColor'

const PALETTE = [
  '#35e0ff',
  '#4dffb8',
  '#ffc857',
  '#9d8cff',
  '#ff7bd5',
  '#ff5d73',
  '#7fe7ff',
  '#b6ff7a',
]

const LATENCY_BUCKET_MIDPOINTS = [50, 150, 250, 400, 650, 1000, 1600, 2500]
const LATENCY_COLORS = LATENCY_BUCKET_MIDPOINTS.map(value => latencyColor(value))

const ALIVE_COLORS = [
  '#7fe7ff',
  '#6fe8f2',
  '#5fe9e2',
  '#4df0cf',
  '#4dffb8',
  '#7dffb0',
  '#a9ff9a',
  '#d0ff8a',
]

const AXIS_TEXT = '#8ca3bd'
const MUTED_TEXT = '#526a84'
const GRID_LINE = 'rgba(120, 170, 220, 0.1)'
const TOOLTIP_BG = 'rgba(4, 12, 24, 0.96)'
const TOOLTIP_BORDER = 'rgba(86, 200, 255, 0.32)'

function tooltipBase() {
  return {
    backgroundColor: TOOLTIP_BG,
    borderColor: TOOLTIP_BORDER,
    borderWidth: 1,
    padding: [8, 10],
    textStyle: { color: '#eaf4ff', fontSize: 11 },
    extraCssText: 'box-shadow: 0 12px 32px rgba(0,0,0,.5); border-radius: 8px;',
  }
}

function legendBase() {
  return {
    type: 'scroll',
    orient: 'vertical',
    right: 2,
    top: 'middle',
    itemWidth: 8,
    itemHeight: 8,
    itemGap: 8,
    icon: 'circle',
    textStyle: { color: AXIS_TEXT, fontSize: 9.5 },
    pageTextStyle: { color: MUTED_TEXT },
  }
}

function pieSeries(data) {
  return {
    type: 'pie',
    radius: ['44%', '70%'],
    center: ['36%', '52%'],
    avoidLabelOverlap: true,
    itemStyle: {
      borderColor: '#07111f',
      borderWidth: 2,
      borderRadius: 4,
    },
    label: { show: false },
    labelLine: { show: false },
    emphasis: {
      scale: true,
      scaleSize: 6,
      itemStyle: {
        shadowBlur: 18,
        shadowColor: 'rgba(53, 224, 255, 0.4)',
      },
    },
    data,
  }
}

function makeDonutOption(items, name) {
  const total = items.reduce((sum, item) => sum + item.count, 0)
  const data = items.map((item, index) => ({
    name: item.label,
    value: item.count,
    itemStyle: { color: item.color || PALETTE[index % PALETTE.length] },
  }))

  return {
    animationDuration: 700,
    color: PALETTE,
    tooltip: {
      ...tooltipBase(),
      trigger: 'item',
      formatter: params => {
        const percent = total ? ((params.value / total) * 100).toFixed(1) : '0.0'
        return (
          `${params.marker}<strong>${params.name}</strong><br/>` +
          `数量：${formatNumber(params.value)}<br/>` +
          `占比：${percent}%`
        )
      },
    },
    legend: {
      ...legendBase(),
      formatter: param => param,
    },
    series: [pieSeries(data)],
    graphic: [
      {
        type: 'text',
        left: '36%',
        top: '46%',
        style: {
          text: String(total),
          fill: '#eaf4ff',
          fontSize: 19,
          fontWeight: 650,
          fontFamily: 'Cascadia Code, Consolas, monospace',
          textAlign: 'center',
        },
      },
      {
        type: 'text',
        left: '36%',
        top: '57%',
        style: {
          text: name,
          fill: MUTED_TEXT,
          fontSize: 9,
          textAlign: 'center',
        },
      },
    ],
  }
}

export function buildProtocolOption(summary) {
  const items = (summary?.schemeDistribution || []).map((item, index) => ({
    label: protocolLabel(item.key),
    count: item.count,
    color: PALETTE[index % PALETTE.length],
  }))
  return makeDonutOption(items, '协议总量')
}

export function buildAnonymityOption(summary) {
  const items = (summary?.anonymityDistribution || []).map((item, index) => ({
    label: anonymityLabel(item.key),
    count: item.count,
    color: ['#4dffb8', '#35e0ff', '#ffc857', '#7b8ba3'][index % 4],
  }))
  return makeDonutOption(items, '匿名分布')
}

function makeHistogramOption(buckets, colors) {
  const total = buckets.reduce((sum, item) => sum + item.count, 0)

  return {
    animationDuration: 650,
    tooltip: {
      ...tooltipBase(),
      trigger: 'axis',
      axisPointer: {
        type: 'shadow',
        shadowStyle: { color: 'rgba(53,224,255,0.06)' },
      },
      formatter: params => {
        const item = params[0]
        if (!item) {
          return ''
        }
        const percent = total ? ((item.value / total) * 100).toFixed(1) : '0.0'
        return (
          `<strong>${item.name}</strong><br/>` +
          `节点数：${formatNumber(item.value)}<br/>` +
          `占比：${percent}%`
        )
      },
    },
    grid: { left: 34, right: 12, top: 18, bottom: 34 },
    xAxis: {
      type: 'category',
      data: buckets.map(item => item.label),
      axisLine: { lineStyle: { color: 'rgba(86,160,255,0.16)' } },
      axisTick: { show: false },
      axisLabel: { color: AXIS_TEXT, fontSize: 8.5, interval: 0, rotate: 24 },
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: GRID_LINE, type: 'dashed' } },
      axisLabel: { color: MUTED_TEXT, fontSize: 8.5 },
    },
    series: [
      {
        type: 'bar',
        barWidth: '100%',
        barGap: '0%',
        barCategoryGap: '0%',
        data: buckets.map((item, index) => ({
          value: item.count,
          itemStyle: {
            borderRadius: 0,
            color: colors[index % colors.length],
            opacity: 0.82,
          },
        })),
        emphasis: {
          itemStyle: {
            opacity: 1,
            shadowBlur: 16,
            shadowColor: 'rgba(53,224,255,0.45)',
          },
        },
      },
    ],
  }
}

export function buildLatencyOption(summary) {
  return makeHistogramOption(summary?.latencyBuckets || [], LATENCY_COLORS)
}

export function buildAliveOption(summary) {
  return makeHistogramOption(summary?.aliveBuckets || [], ALIVE_COLORS)
}

export function buildCountryOption(summary, topK = 8) {
  const countries = (summary?.countries || []).slice(0, topK)
  const total = (summary?.total || 0)
  const displayed = [...countries].reverse()

  return {
    animationDuration: 700,
    tooltip: {
      ...tooltipBase(),
      trigger: 'axis',
      axisPointer: {
        type: 'shadow',
        shadowStyle: { color: 'rgba(53,224,255,0.05)' },
      },
      formatter: params => {
        const item = params[0]
        if (!item) {
          return ''
        }
        const country = displayed[item.dataIndex]
        const percent = total ? ((country.count / total) * 100).toFixed(1) : '0.0'
        return (
          `<strong>${flagEmoji(country.code)} ${country.name}</strong><br/>` +
          `节点数：${formatNumber(country.count)}（${percent}%）<br/>` +
          `平均延迟：${formatLatency(country.avgLatencyMs)}<br/>` +
          `高匿占比：${formatPercent(country.eliteRatio * 100)}`
        )
      },
    },
    grid: { left: 106, right: 40, top: 14, bottom: 12 },
    xAxis: {
      type: 'value',
      axisLabel: { show: false },
      splitLine: { lineStyle: { color: GRID_LINE, type: 'dashed' } },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'category',
      data: displayed.map(item => `${flagEmoji(item.code)} ${item.name}`),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: {
        color: AXIS_TEXT,
        fontSize: 9,
        margin: 8,
        width: 96,
        overflow: 'truncate',
      },
    },
    series: [
      {
        type: 'bar',
        barWidth: 9,
        showBackground: true,
        backgroundStyle: {
          color: 'rgba(86,160,255,0.05)',
          borderRadius: 5,
        },
        data: displayed.map((item, index) => ({
          value: item.count,
          itemStyle: {
            borderRadius: [0, 5, 5, 0],
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 1,
              y2: 0,
              colorStops: [
                { offset: 0, color: 'rgba(53,224,255,0.24)' },
                {
                  offset: 1,
                  color: PALETTE[index % PALETTE.length],
                },
              ],
            },
          },
        })),
        label: {
          show: true,
          position: 'right',
          color: AXIS_TEXT,
          fontFamily: 'Cascadia Code, Consolas, monospace',
          fontSize: 8.5,
        },
        emphasis: {
          itemStyle: {
            shadowBlur: 14,
            shadowColor: 'rgba(53,224,255,0.5)',
          },
        },
      },
    ],
  }
}

export function buildChartOption(type, summary, topK = 8) {
  switch (type) {
    case 'protocol':
      return buildProtocolOption(summary)
    case 'anonymity':
      return buildAnonymityOption(summary)
    case 'latency':
      return buildLatencyOption(summary)
    case 'alive':
      return buildAliveOption(summary)
    case 'country':
      return buildCountryOption(summary, topK)
    default:
      return {}
  }
}

export const CHART_TABS = [
  { value: 'protocol', label: '协议分布' },
  { value: 'latency', label: '响应时间' },
  { value: 'alive', label: '存活时间' },
  { value: 'anonymity', label: '匿名级别' },
  { value: 'country', label: '国家分布' },
]
