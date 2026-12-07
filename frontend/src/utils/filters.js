/**
 * 筛选条件模型与查询参数构建。
 */

export const PROTOCOL_OPTIONS = [
  { value: 'http', label: 'HTTP' },
  { value: 'https', label: 'HTTPS' },
  { value: 'socks4', label: 'SOCKS4' },
  { value: 'socks5', label: 'SOCKS5' },
]

export const ANONYMITY_OPTIONS = [
  { value: 'elite', label: '高匿 Elite' },
  { value: 'anonymous', label: '匿名 Anonymous' },
  { value: 'transparent', label: '透明 Transparent' },
]

export const LATENCY_PRESETS = [
  { value: '', label: '全部延迟', min: null, max: null },
  { value: 'low', label: '0 – 100 ms', min: null, max: 100 },
  { value: 'fast', label: '100 – 300 ms', min: 100, max: 300 },
  { value: 'medium', label: '300 – 700 ms', min: 300, max: 700 },
  { value: 'slow', label: '700 – 1500 ms', min: 700, max: 1500 },
  { value: 'very-slow', label: '1500 – 3100 ms', min: 1500, max: 3100 },
  { value: 'ultra-slow', label: '3100 – 6300 ms', min: 3100, max: 6300 },
  { value: 'extreme', label: '> 6300 ms', min: 6300, max: null },
]

export const ALIVE_PRESETS = [
  { value: '', label: '全部存活', min: null, max: null },
  { value: 'quarter', label: '0 – 15 分钟', min: null, max: 900 },
  { value: 'hour', label: '15 分钟 – 1 小时', min: 900, max: 3600 },
  { value: 'five-hours', label: '1 – 5 小时', min: 3600, max: 18000 },
  { value: 'day', label: '5 小时 – 1 天', min: 18000, max: 86400 },
  { value: 'six-days', label: '1 – 6 天', min: 86400, max: 518400 },
  { value: 'month', label: '6 – 30 天', min: 518400, max: 2592000 },
  { value: 'long', label: '> 30 天', min: 2592000, max: null },
]

export function createFilters() {
  return {
    schemes: [],
    anonymityLevels: [],
    countryCodes: [],
    minResponseTimeMs: null,
    maxResponseTimeMs: null,
    minAliveSeconds: null,
    maxAliveSeconds: null,
  }
}

export function latencyPresetValue(filters) {
  const matched = LATENCY_PRESETS.find(
    preset =>
      preset.min === (filters.minResponseTimeMs ?? null) &&
      preset.max === (filters.maxResponseTimeMs ?? null),
  )
  return matched ? matched.value : ''
}

export function applyLatencyPreset(filters, presetValue) {
  const preset = LATENCY_PRESETS.find(item => item.value === presetValue) || LATENCY_PRESETS[0]
  return {
    ...filters,
    minResponseTimeMs: preset.min,
    maxResponseTimeMs: preset.max,
  }
}

export function alivePresetValue(filters) {
  const matched = ALIVE_PRESETS.find(
    preset =>
      preset.min === (filters.minAliveSeconds ?? null) &&
      preset.max === (filters.maxAliveSeconds ?? null),
  )
  return matched ? matched.value : ''
}

export function applyAlivePreset(filters, presetValue) {
  const preset = ALIVE_PRESETS.find(item => item.value === presetValue) || ALIVE_PRESETS[0]
  return {
    ...filters,
    minAliveSeconds: preset.min,
    maxAliveSeconds: preset.max,
  }
}

export function proxyAliveSeconds(proxy) {
  const firstSeen = proxy?.status?.firstSeenAt
  if (firstSeen === null || firstSeen === undefined || firstSeen === 0) {
    return null
  }
  return Math.max(0, Date.now() / 1000 - Number(firstSeen))
}

export function hasAliveFilter(filters) {
  return (
    (filters.minAliveSeconds !== null && filters.minAliveSeconds !== undefined) ||
    (filters.maxAliveSeconds !== null && filters.maxAliveSeconds !== undefined)
  )
}

export function matchesAliveFilter(proxy, filters) {
  if (!hasAliveFilter(filters)) {
    return true
  }
  const alive = proxyAliveSeconds(proxy)
  if (alive === null) {
    return false
  }
  if (
    filters.minAliveSeconds !== null &&
    filters.minAliveSeconds !== undefined &&
    alive < filters.minAliveSeconds
  ) {
    return false
  }
  if (
    filters.maxAliveSeconds !== null &&
    filters.maxAliveSeconds !== undefined &&
    alive > filters.maxAliveSeconds
  ) {
    return false
  }
  return true
}

export function filterByAlive(proxies, filters) {
  const list = Array.isArray(proxies) ? proxies : []
  if (!hasAliveFilter(filters)) {
    return list
  }
  return list.filter(proxy => matchesAliveFilter(proxy, filters))
}

export function countActiveFilters(filters) {
  let count = 0
  count += filters.schemes?.length || 0
  count += filters.anonymityLevels?.length || 0
  count += filters.countryCodes?.length || 0
  if (
    (filters.minResponseTimeMs !== null && filters.minResponseTimeMs !== undefined) ||
    (filters.maxResponseTimeMs !== null && filters.maxResponseTimeMs !== undefined)
  ) {
    count += 1
  }
  if (hasAliveFilter(filters)) {
    count += 1
  }
  return count
}

export function isFiltered(filters) {
  return countActiveFilters(filters) > 0
}

export function buildQueryParams(filters, limit) {
  const params = new URLSearchParams()
  ;(filters.schemes || []).forEach(value => params.append('schemes', value))
  ;(filters.anonymityLevels || []).forEach(value => params.append('anonymity_levels', value))
  ;(filters.countryCodes || []).forEach(value => params.append('country_codes', value))
  if (filters.minResponseTimeMs !== null && filters.minResponseTimeMs !== undefined) {
    params.set('min_response_time_ms', String(filters.minResponseTimeMs))
  }
  if (filters.maxResponseTimeMs !== null && filters.maxResponseTimeMs !== undefined) {
    params.set('max_response_time_ms', String(filters.maxResponseTimeMs))
  }
  if (limit) {
    params.set('limit', String(limit))
  }
  params.set('sort_by', 'response_time')
  return params
}

export function matchesFilters(proxy, filters) {
  const scheme = proxy?.scheme || ''
  if (filters.schemes?.length && !filters.schemes.includes(scheme)) {
    return false
  }

  const anonymity = proxy?.status?.anonymityLevel || 'unknown'
  if (filters.anonymityLevels?.length && !filters.anonymityLevels.includes(anonymity)) {
    return false
  }

  const countryCode = proxy?.metadata?.countryCode
  if (filters.countryCodes?.length && !filters.countryCodes.includes(countryCode)) {
    return false
  }

  const latency = proxy?.status?.responseTimeMs
  if (filters.minResponseTimeMs !== null && filters.minResponseTimeMs !== undefined) {
    if (latency === null || latency === undefined || latency < filters.minResponseTimeMs) {
      return false
    }
  }
  if (filters.maxResponseTimeMs !== null && filters.maxResponseTimeMs !== undefined) {
    if (latency === null || latency === undefined || latency > filters.maxResponseTimeMs) {
      return false
    }
  }

  if (!matchesAliveFilter(proxy, filters)) {
    return false
  }
  return true
}

export function filterProxies(proxies, filters) {
  return (proxies || []).filter(proxy => matchesFilters(proxy, filters))
}
