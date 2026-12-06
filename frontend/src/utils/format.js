/**
 * 通用格式化工具。
 */

export function formatNumber(value, digits = 0) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '--'
  }
  return Number(value).toLocaleString('zh-CN', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
}

export function formatLatency(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '--'
  }
  const digits = Number(value) < 10 ? 1 : 0
  return `${Number(value).toFixed(digits)} ms`
}

export function formatPercent(value, digits = 1) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '--'
  }
  return `${Number(value).toFixed(digits)}%`
}

export function formatDuration(seconds) {
  if (seconds === null || seconds === undefined || Number.isNaN(Number(seconds))) {
    return '--'
  }
  const total = Math.max(0, Math.round(Number(seconds)))
  if (total < 60) {
    return `${total} 秒`
  }
  if (total < 3600) {
    return `${Math.floor(total / 60)} 分 ${total % 60} 秒`
  }
  if (total < 86400) {
    return `${Math.floor(total / 3600)} 小时 ${Math.floor((total % 3600) / 60)} 分`
  }
  return `${Math.floor(total / 86400)} 天 ${Math.floor((total % 86400) / 3600)} 小时`
}

export function formatDateTime(value) {
  if (!value) {
    return '--'
  }
  const timestamp = Number(value) < 1e12 ? Number(value) * 1000 : Number(value)
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) {
    return '--'
  }
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

export function formatClock(value) {
  if (!value) {
    return '--'
  }
  const timestamp = Number(value) < 1e12 ? Number(value) * 1000 : Number(value)
  return new Date(timestamp).toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

export function latencyClass(value) {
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

export function flagEmoji(countryCode) {
  if (!countryCode || countryCode.length !== 2) {
    return '🌐'
  }
  const codePoints = countryCode
    .toUpperCase()
    .split('')
    .map(char => 127397 + char.charCodeAt(0))
  return String.fromCodePoint(...codePoints)
}

export function protocolLabel(scheme) {
  return String(scheme || 'unknown').toUpperCase()
}

export function anonymityLabel(level) {
  const labels = {
    elite: '高匿',
    anonymous: '匿名',
    transparent: '透明',
    unknown: '未知',
  }
  return labels[level] || level || '未知'
}
