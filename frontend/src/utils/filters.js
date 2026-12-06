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
  { value: 'low', label: '≤ 100 ms', min: null, max: 100 },
  { value: 'fast', label: '100 – 300 ms', min: 100, max: 300 },
  { value: 'medium', label: '300 – 600 ms', min: 300, max: 600 },
  { value: 'slow', label: '600 – 1000 ms', min: 600, max: 1000 },
  { value: 'very-slow', label: '> 1000 ms', min: 1000, max: null },
]

export function createFilters() {
  return {
    schemes: [],
    anonymityLevels: [],
    countryCodes: [],
    minResponseTimeMs: null,
    maxResponseTimeMs: null,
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
  return true
}

export function filterProxies(proxies, filters) {
  return (proxies || []).filter(proxy => matchesFilters(proxy, filters))
}
