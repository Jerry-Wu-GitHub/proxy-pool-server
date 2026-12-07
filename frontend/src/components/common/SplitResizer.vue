<template>
  <div
    class="split-resizer"
    :class="[orientation, { active }]"
    role="separator"
    :aria-orientation="orientation === 'vertical' ? 'vertical' : 'horizontal'"
    @pointerdown="onPointerDown"
  ></div>
</template>

<script setup>
import { onBeforeUnmount, ref } from 'vue'

const props = defineProps({
  orientation: { type: String, default: 'vertical' },
})

const emit = defineEmits(['drag-start', 'drag', 'drag-end'])

const active = ref(false)
let startX = 0
let startY = 0

function onPointerDown(event) {
  if (event.button !== 0) {
    return
  }
  event.preventDefault()
  active.value = true
  startX = event.clientX
  startY = event.clientY
  document.body.style.cursor =
    props.orientation === 'vertical' ? 'col-resize' : 'row-resize'
  document.body.style.userSelect = 'none'
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('pointercancel', onPointerUp)
  emit('drag-start')
}

function onPointerMove(event) {
  if (!active.value) {
    return
  }
  emit('drag', {
    clientX: event.clientX,
    clientY: event.clientY,
    deltaX: event.clientX - startX,
    deltaY: event.clientY - startY,
  })
}

function onPointerUp() {
  if (!active.value) {
    return
  }
  active.value = false
  document.body.style.cursor = ''
  document.body.style.userSelect = ''
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('pointercancel', onPointerUp)
  emit('drag-end')
}

onBeforeUnmount(() => {
  if (active.value) {
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', onPointerUp)
    window.removeEventListener('pointercancel', onPointerUp)
  }
})
</script>
