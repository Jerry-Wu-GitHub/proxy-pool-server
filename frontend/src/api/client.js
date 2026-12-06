/**
 * 后端 API 客户端。
 */

import { buildQueryParams } from '@/utils/filters'

const API_BASE = '/api/v1'

function parseErrorPayload(text) {
  try {
    const payload = JSON.parse(text)
    return payload?.message || payload?.detail || null
  } catch (error) {
    return null
  }
}

async function requestPayload(path, options = {}, timeoutMs = 60000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(`${API_BASE}${path}`, {
      ...options,
      signal: controller.signal,
    })
    const text = await response.text()
    if (!response.ok) {
      const message = parseErrorPayload(text) || `请求失败（${response.status}）`
      throw new Error(message)
    }
    if (!text) {
      return null
    }
    return JSON.parse(text)
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new Error('请求超时，请稍后重试')
    }
    throw error
  } finally {
    clearTimeout(timer)
  }
}

async function requestJson(path, options = {}, timeoutMs = 60000) {
  const payload = await requestPayload(path, options, timeoutMs)
  return payload?.data ?? payload
}

/**
 * 查询代理列表。
 *
 * @param {object} filters 前端筛选条件。
 * @param {number} limit 最大返回数量。
 * @returns {Promise<{proxies: object[], total: number, meta: object}>}
 */
export async function fetchProxies(filters, limit = 5000) {
  const params = buildQueryParams(filters, limit)
  const payload = await requestPayload(`/proxies?${params.toString()}`)
  const proxies = Array.isArray(payload?.data) ? payload.data : []
  const total = Number(payload?.meta?.total ?? proxies.length)
  return { proxies, total, meta: payload?.meta || {} }
}

/**
 * 请求后端确保代理池管道正在运行。
 */
export async function requestRefresh() {
  return requestJson('/proxies/refresh', { method: 'POST' }, 60000)
}

function parseSseBlock(block) {
  const lines = block.split(/\r?\n/)
  const dataLines = lines
    .filter(line => line.startsWith('data:'))
    .map(line => line.slice(5).trim())
  if (!dataLines.length) {
    return null
  }
  return dataLines.join('\n')
}

/**
 * 与 AI 助手对话并消费 OpenAI 格式的 SSE 流。
 *
 * @param {object} payload 请求体。
 * @param {object} handlers 流式回调。
 * @param {AbortSignal} signal 中止信号。
 */
export async function streamChat(payload, handlers, signal) {
  const response = await fetch(`${API_BASE}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  })

  if (!response.ok || !response.body) {
    const text = await response.text()
    throw new Error(parseErrorPayload(text) || `AI 请求失败（${response.status}）`)
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''

  while (true) {
    const { value, done } = await reader.read()
    if (done) {
      break
    }
    buffer += decoder.decode(value, { stream: true })

    const blocks = buffer.split(/\r?\n\r?\n/)
    buffer = blocks.pop() || ''

    for (const block of blocks) {
      const data = parseSseBlock(block)
      if (!data || data === '[DONE]') {
        continue
      }
      let chunk
      try {
        chunk = JSON.parse(data)
      } catch (error) {
        continue
      }
      if (chunk.error) {
        throw new Error(chunk.error.message || 'AI 服务异常')
      }
      if (chunk.model) {
        handlers.onModel?.(chunk.model)
      }
      const choice = chunk.choices?.[0]
      if (!choice) {
        continue
      }
      const delta = choice.delta || {}
      if (delta.content) {
        handlers.onDelta?.(delta.content)
      }
      if (delta.tool_calls?.length) {
        handlers.onToolCall?.()
      }
      if (choice.finish_reason === 'tool_calls') {
        handlers.onToolRound?.()
      }
    }
  }

  handlers.onDone?.()
}
