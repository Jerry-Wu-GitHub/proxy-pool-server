<template>
  <div
    class="heatmap-stage"
    :class="{ 'is-dragging': dragging }"
    @pointerdown="handlePointerDown"
    @pointermove="handlePointerMove"
    @pointerup="handlePointerUp"
    @pointerleave="handlePointerUp"
    @wheel.prevent="handleWheel"
  >
    <div ref="container" class="heatmap-container"></div>
    <div v-if="isEmpty" class="heatmap-empty">当前维度组合没有可绘制的数据</div>
    <div v-else class="heatmap-caption">
      X 轴：{{ data.xDimensionLabel }} · Z 轴：{{ data.zDimensionLabel }} · 高度：{{ data.metricLabel }}
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as THREE from 'three'

const props = defineProps({
  data: { type: Object, required: true },
})

const container = ref(null)
const dragging = ref(false)
const isEmpty = computed(() => !props.data || props.data.cells.length === 0)

let renderer = null
let scene = null
let camera = null
let barGroup = null
let gridHelper = null
let observer = null
let frameId = 0

const view = {
  yaw: 0.72,
  pitch: 0.62,
  distance: 11,
  target: new THREE.Vector3(0, 1.2, 0),
  pointer: null,
}

function initScene() {
  if (!container.value) {
    return
  }
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.setClearColor(0x000000, 0)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  container.value.appendChild(renderer.domElement)

  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(44, 1, 0.1, 200)

  scene.add(new THREE.AmbientLight(0x7fa6c8, 1.2))
  const keyLight = new THREE.DirectionalLight(0xd9f2ff, 2.1)
  keyLight.position.set(6, 10, 7)
  scene.add(keyLight)
  const rimLight = new THREE.DirectionalLight(0x4d7dff, 0.9)
  rimLight.position.set(-7, 4, -6)
  scene.add(rimLight)

  barGroup = new THREE.Group()
  scene.add(barGroup)

  updateCamera()
  resize()
  observer = new ResizeObserver(resize)
  observer.observe(container.value)
  animate()
}

function resize() {
  if (!renderer || !container.value) {
    return
  }
  const width = container.value.clientWidth
  const height = container.value.clientHeight
  if (!width || !height) {
    return
  }
  camera.aspect = width / height
  camera.updateProjectionMatrix()
  renderer.setSize(width, height, false)
}

function updateCamera() {
  if (!camera) {
    return
  }
  const { yaw, pitch, distance, target } = view
  camera.position.set(
    target.x + distance * Math.cos(pitch) * Math.sin(yaw),
    target.y + distance * Math.sin(pitch),
    target.z + distance * Math.cos(pitch) * Math.cos(yaw),
  )
  camera.lookAt(target)
}

function animate() {
  frameId = requestAnimationFrame(animate)
  if (renderer && scene && camera) {
    renderer.render(scene, camera)
  }
}

function handlePointerDown(event) {
  dragging.value = true
  view.pointer = { x: event.clientX, y: event.clientY }
  event.currentTarget.setPointerCapture?.(event.pointerId)
}

function handlePointerMove(event) {
  if (!dragging.value || !view.pointer) {
    return
  }
  const deltaX = event.clientX - view.pointer.x
  const deltaY = event.clientY - view.pointer.y
  view.yaw -= deltaX * 0.006
  view.pitch = Math.max(0.12, Math.min(1.35, view.pitch + deltaY * 0.005))
  view.pointer = { x: event.clientX, y: event.clientY }
  updateCamera()
}

function handlePointerUp() {
  dragging.value = false
  view.pointer = null
}

function handleWheel(event) {
  view.distance = Math.max(5, Math.min(26, view.distance + event.deltaY * 0.008))
  updateCamera()
}

function disposeBarGroup() {
  if (!barGroup) {
    return
  }
  barGroup.traverse(object => {
    if (object.geometry) {
      object.geometry.dispose()
    }
    if (object.material) {
      const materials = Array.isArray(object.material) ? object.material : [object.material]
      materials.forEach(material => {
        if (material.map) {
          material.map.dispose()
        }
        material.dispose()
      })
    }
  })
  barGroup.clear()
  if (gridHelper) {
    scene.remove(gridHelper)
    gridHelper.geometry.dispose()
    gridHelper.material.dispose()
    gridHelper = null
  }
}

function textSprite(text) {
  const label = String(text).length > 16 ? `${String(text).slice(0, 15)}…` : String(text)
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 64
  const context = canvas.getContext('2d')
  context.clearRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = 'rgba(220, 238, 255, 0.92)'
  context.font = '600 24px "Segoe UI", "Microsoft YaHei", sans-serif'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(label, canvas.width / 2, canvas.height / 2)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
  })
  const sprite = new THREE.Sprite(material)
  sprite.scale.set(1.7, 0.42, 1)
  return sprite
}

function buildBars() {
  disposeBarGroup()
  const data = props.data
  if (!data || !data.cells.length || !data.xLabels.length || !data.zLabels.length) {
    return
  }

  const xCount = data.xLabels.length
  const zCount = data.zLabels.length
  const spacing = 1.25
  const offsetX = ((xCount - 1) * spacing) / 2
  const offsetZ = ((zCount - 1) * spacing) / 2
  const maxValue = data.maxValue || 1

  const gridSize = Math.max(xCount, zCount) * spacing + 2
  gridHelper = new THREE.GridHelper(gridSize, Math.max(xCount, zCount) + 1, 0x2b6f9e, 0x14344f)
  gridHelper.position.y = 0
  scene.add(gridHelper)

  data.cells.forEach(cell => {
    const normalized = maxValue > 0 ? Math.max(0, cell.value / maxValue) : 0
    const height = 0.18 + normalized * 4.4
    const baseColor = new THREE.Color().setHSL(
      0.55 + normalized * 0.12,
      0.72 + normalized * 0.2,
      0.62 - normalized * 0.32,
    )

    const geometry = new THREE.BoxGeometry(0.86, height, 0.86)
    const positions = geometry.getAttribute('position')
    const colorArray = new Float32Array(positions.count * 3)
    for (let index = 0; index < positions.count; index += 1) {
      const ratio = THREE.MathUtils.clamp(
        (positions.getY(index) + height / 2) / height,
        0,
        1,
      )
      const shade = 0.58 + (1 - ratio) * 0.42
      colorArray[index * 3] = baseColor.r * shade
      colorArray[index * 3 + 1] = baseColor.g * shade
      colorArray[index * 3 + 2] = baseColor.b * shade
    }
    geometry.setAttribute(
      'color',
      new THREE.BufferAttribute(colorArray, 3),
    )

    const material = new THREE.MeshPhongMaterial({
      vertexColors: true,
      emissive: baseColor.clone().multiplyScalar(0.24),
      shininess: 50,
      specular: 0x98e8ff,
      transparent: true,
      opacity: 0.92,
    })
    const box = new THREE.Mesh(geometry, material)
    box.position.set(
      cell.x * spacing - offsetX,
      height / 2,
      cell.z * spacing - offsetZ,
    )
    barGroup.add(box)
  })

  data.xLabels.forEach((label, index) => {
    const sprite = textSprite(label)
    sprite.position.set(index * spacing - offsetX, 0.08, offsetZ + 0.85)
    barGroup.add(sprite)
  })
  data.zLabels.forEach((label, index) => {
    const sprite = textSprite(label)
    sprite.position.set(-offsetX - 1.05, 0.08, index * spacing - offsetZ)
    sprite.scale.set(1.7, 0.42, 1)
    barGroup.add(sprite)
  })

  view.target.set(0, 1.1, 0)
  view.distance = Math.max(8, Math.max(xCount, zCount) * 1.15 + 3)
  updateCamera()
}

watch(
  () => props.data,
  () => buildBars(),
  { deep: true },
)

onMounted(() => {
  initScene()
  buildBars()
})

onBeforeUnmount(() => {
  cancelAnimationFrame(frameId)
  observer?.disconnect()
  disposeBarGroup()
  renderer?.dispose()
  renderer?.domElement?.remove()
  renderer = null
  scene = null
  camera = null
})
</script>
