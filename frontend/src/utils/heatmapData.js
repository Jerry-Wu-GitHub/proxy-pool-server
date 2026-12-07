/**
 * 三维热力图数据构建。
 *
 * 把代理集合按两个维度分桶，统计每个格子的数量、平均响应时间与平均存活时间。
 */

import { anonymityLabel, protocolLabel } from './format'
import {
  aliveBucketIndex,
  aliveBucketLabels,
  latencyBucketIndex,
  latencyBucketLabels,
} from './stats'

export const HEATMAP_DIMENSIONS = [
  { value: 'protocol', label: '协议类型' },
  { value: 'latency', label: '响应时间' },
  { value: 'alive', label: '存活时间' },
  { value: 'anonymity', label: '匿名级别' },
  { value: 'country', label: '国家' },
]

export const HEATMAP_METRICS = [
  { value: 'count', label: '数量' },
  { value: 'latency', label: '平均响应时间' },
  { value: 'alive', label: '平均存活时间' },
]

const COUNTRY_HEATMAP_LIMIT = 12

export function dimensionLabel(value) {
  return HEATMAP_DIMENSIONS.find(item => item.value === value)?.label || value
}

export function metricLabel(value) {
  return HEATMAP_METRICS.find(item => item.value === value)?.label || value
}

function aliveSecondsOf(proxy, nowSeconds) {
  const firstSeenAt = proxy?.status?.firstSeenAt
  if (!firstSeenAt) {
    return null
  }
  return Math.max(0, nowSeconds - firstSeenAt)
}

export function proxyDimensionValue(proxy, dimension) {
  if (dimension === 'protocol') {
    return protocolLabel(proxy?.scheme)
  }
  if (dimension === 'latency') {
    const latency = proxy?.status?.responseTimeMs
    if (latency === null || latency === undefined) {
      return '未测量'
    }
    return latencyBucketLabels()[latencyBucketIndex(Number(latency))]
  }
  if (dimension === 'alive') {
    const seconds = aliveSecondsOf(proxy, Date.now() / 1000)
    if (seconds === null) {
      return '未知'
    }
    return aliveBucketLabels()[aliveBucketIndex(seconds)]
  }
  if (dimension === 'anonymity') {
    return anonymityLabel(proxy?.status?.anonymityLevel || 'unknown')
  }
  if (dimension === 'country') {
    const metadata = proxy?.metadata
    if (!metadata) {
      return '未知'
    }
    return metadata.country || metadata.countryCode || '未知'
  }
  return '未知'
}

export function buildDimensionCategories(proxies, dimension) {
  const counter = new Map()
  ;(proxies || []).forEach(proxy => {
    const value = proxyDimensionValue(proxy, dimension)
    counter.set(value, (counter.get(value) || 0) + 1)
  })

  let entries = [...counter.entries()].sort((left, right) => right[1] - left[1])

  if (dimension === 'latency' || dimension === 'alive') {
    const order =
      dimension === 'latency' ? latencyBucketLabels() : aliveBucketLabels()
    entries = order
      .map(label => [label, counter.get(label) || 0])
      .filter(([, count]) => count > 0)
  }

  const labels = entries.map(([label]) => label)
  if (dimension === 'country') {
    return labels.slice(0, COUNTRY_HEATMAP_LIMIT)
  }
  return labels
}

function orderedLabels(categories, order) {
  if (!Array.isArray(order) || order.length === 0) {
    return categories
  }
  const known = new Set(categories)
  const result = order.filter(label => known.has(label))
  categories.forEach(label => {
    if (!result.includes(label)) {
      result.push(label)
    }
  })
  return result
}

export function buildHeatmapData(
  proxies,
  xDimension,
  zDimension,
  metric,
  xOrder = null,
  zOrder = null,
) {
  const list = Array.isArray(proxies) ? proxies : []
  const nowSeconds = Date.now() / 1000
  const xLabels = orderedLabels(
    buildDimensionCategories(list, xDimension),
    xOrder,
  )
  const zLabels = orderedLabels(
    buildDimensionCategories(list, zDimension),
    zOrder,
  )

  const xIndex = new Map(xLabels.map((label, index) => [label, index]))
  const zIndex = new Map(zLabels.map((label, index) => [label, index]))
  const cellMap = new Map()

  list.forEach(proxy => {
    const xLabel = proxyDimensionValue(proxy, xDimension)
    const zLabel = proxyDimensionValue(proxy, zDimension)
    if (!xIndex.has(xLabel) || !zIndex.has(zLabel)) {
      return
    }
    const key = `${xLabel}\u0000${zLabel}`
    const cell = cellMap.get(key) || {
      x: xIndex.get(xLabel),
      z: zIndex.get(zLabel),
      xLabel,
      zLabel,
      count: 0,
      latencyTotal: 0,
      latencyCount: 0,
      aliveTotal: 0,
      aliveCount: 0,
    }
    cell.count += 1
    const latency = proxy?.status?.responseTimeMs
    if (latency !== null && latency !== undefined) {
      cell.latencyTotal += Number(latency)
      cell.latencyCount += 1
    }
    const aliveSeconds = aliveSecondsOf(proxy, nowSeconds)
    if (aliveSeconds !== null) {
      cell.aliveTotal += aliveSeconds
      cell.aliveCount += 1
    }
    cellMap.set(key, cell)
  })

  const cells = [...cellMap.values()].map(cell => {
    let value = cell.count
    if (metric === 'latency') {
      value = cell.latencyCount ? cell.latencyTotal / cell.latencyCount : 0
    } else if (metric === 'alive') {
      value = cell.aliveCount ? cell.aliveTotal / cell.aliveCount : 0
    }
    return {
      x: cell.x,
      z: cell.z,
      xLabel: cell.xLabel,
      zLabel: cell.zLabel,
      count: cell.count,
      value: Number(value.toFixed(1)),
    }
  })

  const values = cells.map(cell => cell.value)
  return {
    xLabels,
    zLabels,
    cells,
    maxValue: values.length ? Math.max(...values) : 0,
    minValue: values.length ? Math.min(...values) : 0,
    metricLabel: metricLabel(metric),
    xDimensionLabel: dimensionLabel(xDimension),
    zDimensionLabel: dimensionLabel(zDimension),
  }
}
