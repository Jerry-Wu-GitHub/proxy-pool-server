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

    <main class="app-main">
      <aside class="app-column left">
        <StatsPanel :summary="summary" :proxies="proxies" :loading="loading" />
      </aside>

      <section class="app-column center">
        <GlobeView :proxies="proxies" :total="total" :loading="loading" />
      </section>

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
import { fetchProxies, requestRefresh } from '@/api/client'
import { createFilters, isFiltered } from '@/utils/filters'
import { computeSummary } from '@/utils/stats'

const AUTO_REFRESH_MS = 60000
const PROXY_LIMIT = 5000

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
    proxies.value = result.proxies
    total.value = result.total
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
