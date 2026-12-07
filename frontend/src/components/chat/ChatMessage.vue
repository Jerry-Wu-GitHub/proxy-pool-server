<template>
  <div class="chat-message" :class="message.role">
    <div v-if="message.toolActive" class="message-tool-status">查询数据中</div>
    <div class="message-bubble" :class="{ 'is-error': message.error }">
      <div ref="contentElement" class="message-content" v-html="renderedHtml"></div>
      <span
        v-if="showCursor"
        class="typing-cursor"
        aria-hidden="true"
      ></span>
    </div>

    <div class="message-meta">
      <button
        class="message-copy"
        type="button"
        :class="{ copied }"
        @click="copyContent"
      >
        {{ copied ? '已复制' : '复制' }}
      </button>
      <span v-if="modelName" class="message-model">{{ modelName }}</span>
      <span v-if="timeLabel" class="message-time">{{ timeLabel }}</span>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { renderMarkdownToHtml } from '@/utils/markdown'
import { renderMermaidBlocks } from '@/utils/mermaidRenderer'
import { formatClock } from '@/utils/format'

const props = defineProps({
  message: { type: Object, required: true },
  streaming: { type: Boolean, default: false },
})

const contentElement = ref(null)
const copied = ref(false)

let copyTimer = null

const displayContent = computed(
  () => props.message.displayContent ?? props.message.content ?? '',
)

const showCursor = computed(
  () =>
    props.message.role === 'assistant' &&
    props.message.streaming &&
    displayContent.value.length < (props.message.content || '').length,
)

const modelName = computed(() => {
  if (props.message.role !== 'assistant') {
    return ''
  }
  return props.message.model || ''
})

const timeLabel = computed(() => {
  if (!props.message.createdAt) {
    return ''
  }
  return formatClock(props.message.createdAt)
})

const renderedHtml = computed(() => {
  if (props.message.role === 'assistant') {
    return renderMarkdownToHtml(displayContent.value)
  }
  return escapeHtml(displayContent.value).replaceAll('\n', '<br>')
})

function escapeHtml(text) {
  return String(text ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

async function copyContent() {
  const text = props.message.content || ''
  try {
    await navigator.clipboard.writeText(text)
    copied.value = true
    clearTimeout(copyTimer)
    copyTimer = setTimeout(() => {
      copied.value = false
    }, 1500)
  } catch (error) {
    console.warn('复制失败:', error)
  }
}

async function renderRichBlocks() {
  if (!contentElement.value) {
    return
  }
  await nextTick()
  if (!props.streaming) {
    await renderMermaidBlocks(contentElement.value)
  }
}

watch(
  () => [displayContent.value, props.streaming],
  () => renderRichBlocks(),
)

onMounted(() => renderRichBlocks())

onBeforeUnmount(() => {
  clearTimeout(copyTimer)
})
</script>
