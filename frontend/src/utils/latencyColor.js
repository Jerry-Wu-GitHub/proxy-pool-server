/**
 * 响应延迟连续配色。
 *
 * 与左侧「响应时间分布」的同色系保持一致：0 ms 为绿色，
 * 随延迟升高连续过渡到黄色、橙色，达到 6300 ms 及以上才转为红色。
 */

const STOPS = [
  { value: 0, color: [77, 255, 184] },
  { value: 100, color: [109, 255, 207] },
  { value: 300, color: [169, 245, 141] },
  { value: 700, color: [255, 214, 102] },
  { value: 1500, color: [255, 183, 92] },
  { value: 3100, color: [255, 150, 80] },
  { value: 6299, color: [255, 120, 70] },
  { value: 6300, color: [255, 93, 115] },
]

const RED_THRESHOLD = 6300

function toHex(rgb) {
  return `#${rgb.map(channel => channel.toString(16).padStart(2, '0')).join('')}`
}

function interpolate(from, to, ratio) {
  return from.map((channel, index) =>
    Math.round(channel + (to[index] - channel) * ratio),
  )
}

export function latencyColor(value) {
  const latency = Number(value)
  if (!Number.isFinite(latency)) {
    return '#7b8ba3'
  }
  if (latency <= STOPS[0].value) {
    return toHex(STOPS[0].color)
  }
  if (latency >= RED_THRESHOLD) {
    return toHex(STOPS[STOPS.length - 1].color)
  }
  for (let index = 0; index < STOPS.length - 1; index += 1) {
    const start = STOPS[index]
    const end = STOPS[index + 1]
    if (latency < end.value) {
      const ratio = (latency - start.value) / (end.value - start.value)
      return toHex(interpolate(start.color, end.color, ratio))
    }
  }
  return toHex(STOPS[STOPS.length - 1].color)
}

export function latencyColorRgb(value) {
  const hex = latencyColor(value)
  return [
    parseInt(hex.slice(1, 3), 16) / 255,
    parseInt(hex.slice(3, 5), 16) / 255,
    parseInt(hex.slice(5, 7), 16) / 255,
  ]
}

export function latencyGradientCss() {
  const stops = STOPS.map(
    stop => `${toHex(stop.color)} ${((stop.value / RED_THRESHOLD) * 100).toFixed(1)}%`,
  )
  return `linear-gradient(to top, ${stops.join(', ')})`
}
