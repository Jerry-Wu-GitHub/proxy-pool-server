<template>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="open" class="modal-overlay" @mousedown.self="emit('close')">
        <div class="modal-card" role="dialog" aria-modal="true">
          <header class="modal-header">
            <div class="modal-title">
              <slot name="title">{{ title }}</slot>
              <span class="modal-subtitle">
                <slot name="subtitle">{{ subtitle }}</slot>
              </span>
            </div>
            <button class="modal-close" type="button" aria-label="关闭" @click="emit('close')">
              ✕
            </button>
          </header>
          <div class="modal-body">
            <slot></slot>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { onBeforeUnmount, watch } from 'vue'

const props = defineProps({
  open: { type: Boolean, default: false },
  title: { type: String, default: '' },
  subtitle: { type: String, default: '' },
})

const emit = defineEmits(['close'])

function handleKeydown(event) {
  if (event.key === 'Escape') {
    emit('close')
  }
}

watch(
  () => props.open,
  open => {
    if (open) {
      window.addEventListener('keydown', handleKeydown)
    } else {
      window.removeEventListener('keydown', handleKeydown)
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown)
})
</script>
