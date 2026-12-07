<template>
  <div class="app-background">
    <div class="aurora-blob one"></div>
    <div class="aurora-blob two"></div>
    <div class="aurora-blob three"></div>
  </div>

  <div class="app-shell">
    <TopBar
      :filters="filters"
      :country-options="countryCatalog"
      :total="total"
      :loading="loading"
      :syncing="syncing"
      :error="error"
      :last-updated="lastUpdated"
      @update:filters="updateFilters"
      @refresh="handleRefresh"
    />

    <main
      ref="mainElement"
      class="app-main"
      :style="{
        '--left-width': `${leftWidth}px`,
        '--right-width': `${rightWidth}px`,
      }"
    >
      <aside class="app-column left">
        <StatsPanel :summary="summary" :proxies="proxies" :loading="loading" />
      </aside>

      <SplitResizer
        orientation="vertical"
        @drag-start="startLeftDrag"
        @drag="dragLeft"
      />

      <section class="app-column center">
        <GlobeView :proxies="proxies" :total="total" :loading="loading" />
      </section>

      <SplitResizer
        orientation="vertical"
        @drag-start="startRightDrag"
        @drag="dragRight"
      />

      <aside class="app-column right">
        <ChatPanel :filters="filters" />
      </aside>
    </main>
  </div>

  <div class="toast" :class="{ show: toast.visible, 'is-error': toast.isError }">
    {{ toast.message }}
  </div>
</template>

<script setup>
import {
  computed,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  watch,
} from 'vue'

import ChatPanel from '@/components/chat/ChatPanel.vue'
import GlobeView from '@/components/globe/GlobeView.vue'
import TopBar from '@/components/layout/TopBar.vue'
import StatsPanel from '@/components/stats/StatsPanel.vue'
import SplitResizer from '@/components/common/SplitResizer.vue'
import { fetchProxies, requestRefresh } from '@/api/client'
import { createFilters, filterByAlive, hasAliveFilter, isFiltered } from '@/utils/filters'
import { computeSummary } from '@/utils/stats'

const AUTO_REFRESH_MS = 60000
const PROXY_LIMIT = 5000
const RESIZER_SIZE = 12
const LEFT_MIN = 132
const RIGHT_MIN = 210
const CENTER_MIN = 176

const mainElement = ref(null)
const leftWidth = ref(356)
const rightWidth = ref(406)

const filters = ref(createFilters())
const proxies = ref([])
const total = ref(0)
const loading = ref(true)
const syncing = ref(false)
const error = ref('')
const lastUpdated = ref(0)
const countryCatalog = ref([])

const toast = reactive({
  visible: false,
  message: '',
  isError: false,
})

let requestId = 0
let refreshTimer = null
let filterTimer = null
let toastTimer = null

const summary = computed(() => {
  const result = computeSummary(proxies.value)
  if (total.value > result.total) {
    result.total = total.value
  }
  return result
})

function showToast(message, isError = false) {
  toast.message = message
  toast.isError = isError
  toast.visible = true
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    toast.visible = false
  }, 3200)
}

async function loadData() {
  const currentRequest = ++requestId
  loading.value = true
  error.value = ''

  try {
    const result = await fetchProxies(filters.value, PROXY_LIMIT)
    if (currentRequest !== requestId) {
      return
    }
    const aliveActive = hasAliveFilter(filters.value)
    const visibleProxies = filterByAlive(result.proxies, filters.value)
    proxies.value = visibleProxies
    total.value = aliveActive ? visibleProxies.length : result.total
    lastUpdated.value = Date.now()

    if (!isFiltered(filters.value)) {
      const options = computeSummary(result.proxies).countries
      countryCatalog.value = options
    } else if (countryCatalog.value.length === 0) {
      countryCatalog.value = computeSummary(result.proxies).countries
    }
  } catch (requestError) {
    if (currentRequest === requestId) {
      error.value = requestError.message
      showToast(`数据同步失败：${requestError.message}`, true)
    }
  } finally {
    if (currentRequest === requestId) {
      loading.value = false
    }
  }
}

function updateFilters(nextFilters) {
  filters.value = nextFilters
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

let leftStart = 0
let rightStart = 0

function startLeftDrag() {
  leftStart = leftWidth.value
}

function dragLeft({ deltaX }) {
  const total = (mainElement.value?.clientWidth || 0) - 32
  if (total <= 0) {
    return
  }
  const max = total - rightWidth.value - CENTER_MIN - RESIZER_SIZE * 2
  leftWidth.value = Math.round(
    clamp(leftStart + deltaX, LEFT_MIN, Math.max(LEFT_MIN, max)),
  )
}

function startRightDrag() {
  rightStart = rightWidth.value
}

function dragRight({ deltaX }) {
  const total = (mainElement.value?.clientWidth || 0) - 32
  if (total <= 0) {
    return
  }
  const max = total - leftWidth.value - CENTER_MIN - RESIZER_SIZE * 2
  rightWidth.value = Math.round(
    clamp(rightStart - deltaX, RIGHT_MIN, Math.max(RIGHT_MIN, max)),
  )
}

async function handleRefresh() {
  if (syncing.value) {
    return
  }
  syncing.value = true
  try {
    await requestRefresh()
    await loadData()
    showToast(`已同步 ${total.value} 个代理节点`)
  } catch (refreshError) {
    showToast(`同步失败：${refreshError.message}`, true)
  } finally {
    syncing.value = false
  }
}

watch(
  filters,
  () => {
    clearTimeout(filterTimer)
    filterTimer = setTimeout(() => loadData(), 220)
  },
  { deep: true },
)

onMounted(() => {
  loadData()
  refreshTimer = setInterval(() => loadData(), AUTO_REFRESH_MS)
})

onBeforeUnmount(() => {
  clearInterval(refreshTimer)
  clearTimeout(filterTimer)
  clearTimeout(toastTimer)
})
</script>
