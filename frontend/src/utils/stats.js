/**
 * 前端聚合统计。
 *
 * 基于后端返回的代理列表计算 KPI、协议/匿名/延迟/国家分布，
 * 供左侧统计面板与展开图表面板共同使用。
 */

export const LATENCY_BOUNDARIES = [0, 100, 200, 300, 500, 800, 1200, 2000]

export const ALIVE_BOUNDARIES = [
  0,
  3600,
  21600,
  86400,
  259200,
  604800,
  1209600,
  2592000,
]

const ALIVE_BUCKET_LABELS = [
  '0–1h',
  '1–6h',
  '6–24h',
  '1–3d',
  '3–7d',
  '7–14d',
  '14–30d',
  '30d+',
]

export function latencyBucketIndex(latency) {
  for (let index = 0; index < LATENCY_BOUNDARIES.length - 1; index += 1) {
    if (latency < LATENCY_BOUNDARIES[index + 1]) {
      return index
    }
  }
  return LATENCY_BOUNDARIES.length - 1
}

export function latencyBucketLabels() {
  const labels = []
  for (let index = 0; index < LATENCY_BOUNDARIES.length - 1; index += 1) {
    labels.push(`${LATENCY_BOUNDARIES[index]}–${LATENCY_BOUNDARIES[index + 1]}ms`)
  }
  labels.push(`${LATENCY_BOUNDARIES[LATENCY_BOUNDARIES.length - 1]}+ms`)
  return labels
}

export function aliveBucketIndex(seconds) {
  for (let index = 0; index < ALIVE_BOUNDARIES.length - 1; index += 1) {
    if (seconds < ALIVE_BOUNDARIES[index + 1]) {
      return index
    }
  }
  return ALIVE_BOUNDARIES.length - 1
}

export function aliveBucketLabels() {
  return [...ALIVE_BUCKET_LABELS]
}


function average(values) {
  if (!values.length) {
    return null
  }
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function median(values) {
  if (!values.length) {
    return null
  }
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle]
}

function round(value, digits = 1) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return null
  }
  return Number(value.toFixed(digits))
}

function getMetadata(proxy) {
  return proxy?.metadata || null
}

function getStatus(proxy) {
  return proxy?.status || null
}

export function countryNameOf(proxy) {
  const metadata = getMetadata(proxy)
  return metadata?.country || metadata?.countryCode || '未知'
}

export function countryCodeOf(proxy) {
  const metadata = getMetadata(proxy)
  return metadata?.countryCode || metadata?.country || ''
}

export function anonymityOf(proxy) {
  return getStatus(proxy)?.anonymityLevel || 'unknown'
}

export function latencyOf(proxy) {
  const value = getStatus(proxy)?.responseTimeMs
  return value === null || value === undefined ? null : Number(value)
}

export function computeSummary(proxies) {
  const list = Array.isArray(proxies) ? proxies : []
  const nowSeconds = Date.now() / 1000
  const latencies = []
  const aliveSeconds = []
  const schemeCounts = {}
  const anonymityCounts = { elite: 0, anonymous: 0, transparent: 0, unknown: 0 }
  const bucketCounts = new Array(latencyBucketLabels().length).fill(0)
  const aliveBucketCounts = new Array(aliveBucketLabels().length).fill(0)
  const countryMap = new Map()

  list.forEach(proxy => {
    const scheme = proxy.scheme || 'unknown'
    schemeCounts[scheme] = (schemeCounts[scheme] || 0) + 1

    const anonymity = anonymityOf(proxy)
    anonymityCounts[anonymity] = (anonymityCounts[anonymity] || 0) + 1

    const latency = latencyOf(proxy)
    if (latency !== null) {
      latencies.push(latency)
      bucketCounts[latencyBucketIndex(latency)] += 1
    }

    const status = getStatus(proxy)
    if (status?.firstSeenAt) {
      const seconds = Math.max(0, nowSeconds - status.firstSeenAt)
      aliveSeconds.push(seconds)
      aliveBucketCounts[aliveBucketIndex(seconds)] += 1
    }

    const code = countryCodeOf(proxy)
    if (!code) {
      return
    }
    const name = countryNameOf(proxy)
    const entry = countryMap.get(code) || {
      code,
      name,
      count: 0,
      latencyTotal: 0,
      latencyCount: 0,
      eliteCount: 0,
    }
    entry.count += 1
    if (latency !== null) {
      entry.latencyTotal += latency
      entry.latencyCount += 1
    }
    if (anonymity === 'elite') {
      entry.eliteCount += 1
    }
    countryMap.set(code, entry)
  })

  const countries = [...countryMap.values()]
    .map(entry => ({
      code: entry.code,
      name: entry.name,
      count: entry.count,
      avgLatencyMs: entry.latencyCount ? round(entry.latencyTotal / entry.latencyCount) : null,
      eliteRatio: entry.count ? entry.eliteCount / entry.count : 0,
    }))
    .sort((left, right) => right.count - left.count)

  const measuredCount = latencies.length
  const avgLatency = average(latencies)
  const labels = latencyBucketLabels()
  const aliveLabels = aliveBucketLabels()
  const total = list.length
  const eliteCount = anonymityCounts.elite || 0

  return {
    total,
    countryCount: countries.length,
    avgLatencyMs: round(avgLatency),
    medianLatencyMs: round(median(latencies)),
    avgAliveSeconds: round(average(aliveSeconds)),
    measuredCount,
    fastCount: latencies.filter(value => value <= 100).length,
    eliteCount,
    eliteRatio: total ? eliteCount / total : 0,
    schemeDistribution: Object.entries(schemeCounts)
      .map(([key, count]) => ({ key, count }))
      .sort((left, right) => right.count - left.count),
    anonymityDistribution: Object.entries(anonymityCounts)
      .filter(([, count]) => count > 0)
      .map(([key, count]) => ({ key, count })),
    latencyBuckets: labels.map((label, index) => ({
      label,
      count: bucketCounts[index],
    })),
    aliveBuckets: aliveLabels.map((label, index) => ({
      label,
      count: aliveBucketCounts[index],
    })),
    countries,
  }
}


