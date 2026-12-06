<template>
  <div class="chat-message" :class="message.role">
    <div class="message-role">
      {{ roleLabel }}
      <span v-if="message.toolActive"> · 查询数据中</span>
    </div>
    <div class="message-bubble" :class="{ 'is-error': message.error }">
      <div ref="contentElement" class="message-content" v-html="renderedHtml"></div>
      <span
        v-if="showCursor"
        class="typing-cursor"
        aria-hidden="true"
      ></span>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'

import { renderMarkdownToHtml } from '@/utils/markdown'
import { renderMermaidBlocks } from '@/utils/mermaidRenderer'

const props = defineProps({
  message: { type: Object, required: true },
  streaming: { type: Boolean, default: false },
})

const contentElement = ref(null)

const roleLabel = computed(() => {
  if (props.message.role === 'user') {
    return '你'
  }
  return props.message.error ? '系统提示' : 'AI 分析'
})

const displayContent = computed(
  () => props.message.displayContent ?? props.message.content ?? '',
)

const showCursor = computed(
  () =>
    props.message.role === 'assistant' &&
    props.message.streaming &&
    displayContent.value.length < (props.message.content || '').length,
)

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
</script>
