<template>
  <div ref="root" class="filter-dropdown">
    <button
      class="filter-trigger"
      :class="{ active: selectedValues.length > 0 }"
      type="button"
      @click="toggleOpen"
    >
      <span>{{ label }}</span>
      <span v-if="selectedValues.length" class="filter-count">{{ selectedValues.length }}</span>
      <span v-else class="value">{{ allLabel }}</span>
      <span class="chevron">▾</span>
    </button>

    <div v-if="open" class="filter-popover">
      <button
        v-for="option in options"
        :key="option.value"
        class="filter-option"
        :class="{ checked: selectedValues.includes(option.value) }"
        type="button"
        @click="toggleValue(option.value)"
      >
        <span class="check">✓</span>
        <span class="option-text">{{ option.label }}</span>
        <span v-if="option.count !== undefined && option.count !== null" class="option-count">
          {{ option.count }}
        </span>
      </button>
      <div class="filter-popover-footer">
        <button type="button" @click="clear">清空</button>
        <button type="button" @click="open = false">完成</button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps({
  label: { type: String, required: true },
  modelValue: { type: Array, default: () => [] },
  options: { type: Array, default: () => [] },
  allLabel: { type: String, default: '全部' },
})

const emit = defineEmits(['update:modelValue'])

const root = ref(null)
const open = ref(false)
const selectedValues = computed(() => props.modelValue || [])

function toggleOpen() {
  open.value = !open.value
}

function toggleValue(value) {
  const next = new Set(selectedValues.value)
  if (next.has(value)) {
    next.delete(value)
  } else {
    next.add(value)
  }
  emit('update:modelValue', [...next])
}

function clear() {
  emit('update:modelValue', [])
}

function handleOutside(event) {
  if (open.value && root.value && !root.value.contains(event.target)) {
    open.value = false
  }
}

onMounted(() => document.addEventListener('pointerdown', handleOutside))
onBeforeUnmount(() => document.removeEventListener('pointerdown', handleOutside))
</script>
