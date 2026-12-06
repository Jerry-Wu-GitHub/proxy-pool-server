<template>
  <div class="axis-editor">
    <div class="axis-editor-title">{{ title }}（拖动标签调整顺序）</div>
    <div class="axis-label-list">
      <button
        v-for="(label, index) in labels"
        :key="label"
        class="axis-label"
        :class="{ dragging: dragIndex === index, 'drag-over': overIndex === index }"
        type="button"
        draggable="true"
        @dragstart="handleDragStart(index, $event)"
        @dragover.prevent="handleDragOver(index)"
        @dragleave="handleDragLeave(index)"
        @drop.prevent="handleDrop(index)"
        @dragend="resetDrag"
      >
        {{ label }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'

const props = defineProps({
  title: { type: String, required: true },
  labels: { type: Array, default: () => [] },
})

const emit = defineEmits(['reorder'])

const dragIndex = ref(null)
const overIndex = ref(null)

function handleDragStart(index, event) {
  dragIndex.value = index
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', String(index))
  }
}

function handleDragOver(index) {
  if (dragIndex.value !== null) {
    overIndex.value = index
  }
}

function handleDragLeave(index) {
  if (overIndex.value === index) {
    overIndex.value = null
  }
}

function handleDrop(index) {
  if (dragIndex.value === null || dragIndex.value === index) {
    resetDrag()
    return
  }
  const next = [...props.labels]
  const [moved] = next.splice(dragIndex.value, 1)
  next.splice(index, 0, moved)
  emit('reorder', next)
  resetDrag()
}

function resetDrag() {
  dragIndex.value = null
  overIndex.value = null
}
</script>
