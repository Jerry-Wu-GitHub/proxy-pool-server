<template>
  <section class="panel chat-panel">
    <div class="panel-heading chat-heading">
      <div class="heading-left">
        <span>AI 分析助手</span>
      </div>
      <div class="chat-heading-actions">
        <button class="ghost-button" type="button" @click="clearChat">清空</button>
      </div>
    </div>

    <div ref="bodyElement" class="chat-body">
      <div ref="messagesElement" class="chat-messages" @scroll="handleScroll">
        <ChatMessage
          v-for="message in messages"
          :key="message.id"
          :message="message"
          :streaming="Boolean(message.streaming)"
        />
      </div>

      <SplitResizer
        orientation="horizontal"
        class="chat-resizer"
        @drag-start="startComposeDrag"
        @drag="resizeCompose"
      />

      <div ref="composeElement" class="chat-compose" :style="composeStyle">
        <div v-if="sending || isTyping" class="chat-status">
          <span class="dot"></span>
          <span>{{ statusDisplay }}</span>
        </div>

        <div class="chat-suggestions">
          <button
            v-for="suggestion in suggestions"
            :key="suggestion"
            class="suggestion-chip"
            type="button"
            :disabled="sending || isTyping"
            @click="send(suggestion)"
          >
            {{ suggestion }}
          </button>
        </div>

        <form class="composer-card" @submit.prevent="send()">
          <textarea
            ref="inputElement"
            v-model="input"
            class="composer-textarea"
            rows="1"
            maxlength="2000"
            placeholder="问问当前数据，例如：哪些国家的节点延迟最低？"
            @keydown="handleKeydown"
            @input="resizeInput"
          ></textarea>
          <div class="composer-footer">
            <button class="send-button" type="submit" :disabled="sending || isTyping || !input.trim()">
              {{ sending ? '分析中' : '发送' }}
            </button>
          </div>
        </form>

        <div class="chat-disclaimer">
          {{ filterHint }} · AI 结论基于实时代理池数据，请结合实测记录核验
        </div>
      </div>
    </div>
  </section>
</template>

<script setup>
import {
  computed,
  nextTick,
  onBeforeUnmount,
  reactive,
  ref,
} from 'vue'

import ChatMessage from '@/components/chat/ChatMessage.vue'
import SplitResizer from '@/components/common/SplitResizer.vue'
import { streamChat } from '@/api/client'
import { countActiveFilters } from '@/utils/filters'

const props = defineProps({
  filters: { type: Object, required: true },
})

const COMPOSE_MIN = 112
const MESSAGE_MIN = 72
const RESIZER_SIZE = 12

const suggestions = [
  '当前筛选下哪个国家节点最多？',
  '延迟最低的 10 个节点',
  '分析一下响应时间分布',
  '哪些国家的节点质量更稳定？',
]

const bodyElement = ref(null)
const composeElement = ref(null)
const messagesElement = ref(null)
const inputElement = ref(null)
const messages = ref([createWelcomeMessage()])
const history = ref([])
const input = ref('')
const sending = ref(false)
const isTyping = ref(false)
const statusText = ref('')
const composeHeight = ref(null)

const BOTTOM_THRESHOLD = 24

let typingTimer = null
let activeMessage = null
let abortController = null
let scrollScheduled = false
let composeStart = 0
let following = true
let programmaticScrollTop = null

const filterHint = computed(() => {
  const count = countActiveFilters(props.filters)
  return count > 0 ? `已同步 ${count} 项筛选条件` : '当前为全量数据'
})

const statusDisplay = computed(() => {
  if (sending.value) {
    return statusText.value || 'AI 正在思考…'
  }
  return isTyping.value ? 'AI 正在输入…' : ''
})

const composeStyle = computed(() => {
  if (composeHeight.value === null) {
    return {}
  }
  return { height: `${composeHeight.value}px` }
})

function createWelcomeMessage() {
  const content =
    '我是代理池数据助手。可以问我节点分布、延迟、协议结构或具体节点明细，' +
    '所有结论都基于代理池数据库中的实时数据。'
  return {
    id: 'welcome',
    role: 'assistant',
    content,
    displayContent: content,
    createdAt: Date.now(),
  }
}

function isAtBottom(element) {
  return (
    element.scrollHeight - element.scrollTop - element.clientHeight <=
    BOTTOM_THRESHOLD
  )
}

function handleScroll() {
  const element = messagesElement.value
  if (!element) {
    return
  }
  if (programmaticScrollTop !== null) {
    const matched = Math.abs(element.scrollTop - programmaticScrollTop) <= 1
    programmaticScrollTop = null
    if (matched) {
      return
    }
  }
  following = isAtBottom(element)
}

function setScrollTop(element, value) {
  const max = element.scrollHeight - element.clientHeight
  const next = clamp(value, 0, max)
  if (Math.abs(next - element.scrollTop) < 1) {
    return
  }
  programmaticScrollTop = next
  const previousBehavior = element.style.scrollBehavior
  element.style.scrollBehavior = 'auto'
  element.scrollTop = next
  element.style.scrollBehavior = previousBehavior
}

function scrollToLatest() {
  const element = messagesElement.value
  if (!element) {
    return
  }

  const max = element.scrollHeight - element.clientHeight
  let target = max

  const newest = element.lastElementChild
  if (newest) {
    const style = getComputedStyle(element)
    const paddingTop = parseFloat(style.paddingTop) || 0
    const messageTop =
      element.scrollTop +
      newest.getBoundingClientRect().top -
      element.getBoundingClientRect().top -
      paddingTop
    target = Math.min(max, Math.max(0, messageTop))
  }

  if (target > element.scrollTop + 1) {
    setScrollTop(element, target)
  }
}

function scheduleScroll() {
  if (scrollScheduled) {
    return
  }
  scrollScheduled = true
  requestAnimationFrame(() => {
    scrollScheduled = false
    if (!following) {
      return
    }
    scrollToLatest()
  })
}

function startTyping() {
  if (typingTimer) {
    return
  }
  isTyping.value = true
  typingTimer = setInterval(() => {
    const message = activeMessage
    if (!message) {
      stopTyping()
      return
    }
    const fullContent = message.content || ''
    if (message.displayContent.length < fullContent.length) {
      const remaining = fullContent.length - message.displayContent.length
      const step = Math.max(1, Math.min(8, Math.ceil(remaining / 22)))
      message.displayContent = fullContent.slice(
        0,
        message.displayContent.length + step,
      )
      scheduleScroll()
    }
    if (!message.streaming && message.displayContent.length >= fullContent.length) {
      stopTyping()
    }
  }, 18)
}

function stopTyping() {
  if (typingTimer) {
    clearInterval(typingTimer)
    typingTimer = null
  }
  isTyping.value = false
}

function resizeInput() {
  if (!inputElement.value) {
    return
  }
  inputElement.value.style.height = 'auto'
  inputElement.value.style.height = `${Math.min(inputElement.value.scrollHeight, 132)}px`
}

function handleKeydown(event) {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault()
    send()
  }
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function startComposeDrag() {
  composeStart = composeElement.value?.offsetHeight || COMPOSE_MIN
}

function resizeCompose({ deltaY }) {
  const bodyHeight = bodyElement.value?.clientHeight || 0
  if (!bodyHeight) {
    return
  }
  const max = Math.max(COMPOSE_MIN, bodyHeight - MESSAGE_MIN - RESIZER_SIZE)
  composeHeight.value = Math.round(
    clamp(composeStart - deltaY, COMPOSE_MIN, max),
  )
}

async function send(text) {
  const question = String(text ?? input.value).trim()
  if (!question || sending.value || isTyping.value) {
    return
  }

  sending.value = true
  statusText.value = 'AI 正在思考…'
  input.value = ''
  nextTick(resizeInput)

  const userMessage = reactive({
    id: `user-${Date.now()}`,
    role: 'user',
    content: question,
    displayContent: question,
    createdAt: Date.now(),
  })
  messages.value.push(userMessage)
  history.value.push({ role: 'user', content: question })

  const assistantMessage = reactive({
    id: `assistant-${Date.now()}`,
    role: 'assistant',
    content: '',
    displayContent: '',
    streaming: true,
    toolActive: false,
    error: false,
    model: '',
    createdAt: Date.now(),
  })
  messages.value.push(assistantMessage)
  activeMessage = assistantMessage
  startTyping()
  scheduleScroll()

  abortController = new AbortController()

  try {
    await streamChat(
      {
        messages: history.value.slice(-12),
        filters: {
          schemes: [...props.filters.schemes],
          anonymityLevels: [...props.filters.anonymityLevels],
          countryCodes: [...props.filters.countryCodes],
          minResponseTimeMs: props.filters.minResponseTimeMs,
          maxResponseTimeMs: props.filters.maxResponseTimeMs,
        },
      },
      {
        onDelta(delta) {
          const needsParagraphBreak =
            assistantMessage.toolActive &&
            assistantMessage.content.trim().length > 0
          if (needsParagraphBreak) {
            assistantMessage.content += '\n\n'
          }
          assistantMessage.content += delta
          assistantMessage.toolActive = false
          statusText.value = 'AI 正在生成回答…'
          scheduleScroll()
        },
        onToolCall() {
          assistantMessage.toolActive = true
          statusText.value = '正在查询代理池数据库…'
        },
        onModel(model) {
          if (model) {
            assistantMessage.model = String(model).toUpperCase()
          }
        },
      },
      abortController.signal,
    )
    finishAssistant(assistantMessage, null)
  } catch (error) {
    if (!abortController?.signal.aborted) {
      finishAssistant(assistantMessage, error)
    }
  } finally {
    sending.value = false
    statusText.value = ''
    abortController = null
  }
}

function finishAssistant(message, error) {
  message.streaming = false
  message.toolActive = false
  if (error) {
    message.error = true
    const suffix = `AI 服务暂不可用：${error.message || '未知错误'}`
    message.content = message.content
      ? `${message.content}\n\n${suffix}`
      : suffix
  } else if (!message.content.trim()) {
    message.error = true
    message.content = '本次没有收到回答，请稍后重试。'
  } else {
    history.value.push({ role: 'assistant', content: message.content })
  }
  if (message.displayContent.length >= message.content.length) {
    stopTyping()
  }
  scheduleScroll()
}

function clearChat() {
  abortController?.abort()
  stopTyping()
  activeMessage = null
  messages.value = [createWelcomeMessage()]
  history.value = []
  sending.value = false
  statusText.value = ''
  input.value = ''
  following = true
  programmaticScrollTop = null
  nextTick(resizeInput)
}

onBeforeUnmount(() => {
  abortController?.abort()
  stopTyping()
})
</script>
