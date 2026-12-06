/**
 * 三维地球基础场景。
 *
 * 负责渲染器、地球、星空、拖拽/缩放交互与自转控制：
 * 拖动松开后先暂停 5 秒，再用 5 秒匀加速到正常转速。
 */

import * as THREE from 'three'

import { createAtmosphere, createStars } from './globeDecorations'

const NORMAL_SPIN_SPEED = 0.055
const RESUME_DELAY_MS = 5000
const ACCELERATION_MS = 5000
const EARTH_TEXTURE_URL = '/assets/earth-night.jpg'

export class GlobeScene {
  constructor(container) {
    this.container = container
    this.isDragging = false
    this.targetRotationX = 0.16
    this.targetRotationY = -0.65
    this.resumeAt = 0
    this.lastPointer = { x: 0, y: 0 }
    this.frameCallbacks = []
    this.lastFrameTime = performance.now()
    this.animationId = 0
    this.disposed = false

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.domElement.setAttribute('aria-label', '全球代理节点三维地球')
    container.appendChild(this.renderer.domElement)

    this.scene = new THREE.Scene()
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 120)
    this.camera.position.set(0, 0, 3.35)

    this.viewGroup = new THREE.Group()
    this.scene.add(this.viewGroup)

    this.earthGroup = new THREE.Group()
    this.viewGroup.add(this.earthGroup)

    this.stars = createStars()
    this.viewGroup.add(this.stars)

    this.createEarth()
    this.bindEvents()

    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(container)
    this.resize()
    this.animate()
  }

  createEarth() {
    const geometry = new THREE.SphereGeometry(1, 128, 96)
    const material = new THREE.MeshPhongMaterial({
      color: 0x1a3550,
      emissive: 0x06111f,
      emissiveIntensity: 0.7,
      shininess: 12,
      specular: 0x1b4a75,
    })
    this.earth = new THREE.Mesh(geometry, material)
    this.earthGroup.add(this.earth)

    const atmosphere = createAtmosphere()
    this.earthGroup.add(atmosphere)

    this.scene.add(new THREE.AmbientLight(0x6f8ba8, 1.15))
    const keyLight = new THREE.DirectionalLight(0xd9f2ff, 2.1)
    keyLight.position.set(4, 2.5, 5)
    this.scene.add(keyLight)
    const rimLight = new THREE.DirectionalLight(0x2a8dbb, 0.8)
    rimLight.position.set(-4, -1, -4)
    this.scene.add(rimLight)

    const loader = new THREE.TextureLoader()
    loader.load(
      EARTH_TEXTURE_URL,
      texture => {
        if (this.disposed) {
          texture.dispose()
          return
        }
        texture.colorSpace = THREE.SRGBColorSpace
        texture.anisotropy = this.renderer.capabilities.getMaxAnisotropy()
        material.map = texture
        material.color.set(0xffffff)
        material.needsUpdate = true
      },
      undefined,
      () => {
        material.color.set(0x123451)
        material.needsUpdate = true
      },
    )
  }

  bindEvents() {
    const canvas = this.renderer.domElement

    canvas.addEventListener('pointerdown', event => {
      this.isDragging = true
      this.lastPointer = { x: event.clientX, y: event.clientY }
      this.container.classList.add('is-dragging')
      canvas.setPointerCapture?.(event.pointerId)
    })

    canvas.addEventListener('pointermove', event => {
      if (!this.isDragging) {
        return
      }
      const deltaX = event.clientX - this.lastPointer.x
      const deltaY = event.clientY - this.lastPointer.y
      this.targetRotationY += deltaX * 0.0045
      this.targetRotationX = THREE.MathUtils.clamp(
        this.targetRotationX + deltaY * 0.0035,
        -0.9,
        0.9,
      )
      this.lastPointer = { x: event.clientX, y: event.clientY }
    })

    const stopDragging = () => {
      if (!this.isDragging) {
        return
      }
      this.isDragging = false
      this.container.classList.remove('is-dragging')
      this.resumeAt = performance.now() + RESUME_DELAY_MS
    }
    canvas.addEventListener('pointerup', stopDragging)
    canvas.addEventListener('pointerleave', stopDragging)

    canvas.addEventListener(
      'wheel',
      event => {
        event.preventDefault()
        this.camera.position.z = THREE.MathUtils.clamp(
          this.camera.position.z + event.deltaY * 0.0012,
          2.3,
          4.8,
        )
      },
      { passive: false },
    )
  }

  addFrameCallback(callback) {
    this.frameCallbacks.push(callback)
  }

  resize() {
    const width = this.container.clientWidth
    const height = this.container.clientHeight
    if (width <= 0 || height <= 0) {
      return
    }
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(width, height, false)
  }

  spinFactor(now) {
    if (this.isDragging || now < this.resumeAt) {
      return 0
    }
    const elapsed = now - this.resumeAt
    return THREE.MathUtils.clamp(elapsed / ACCELERATION_MS, 0, 1)
  }

  animate() {
    if (this.disposed) {
      return
    }
    this.animationId = requestAnimationFrame(() => this.animate())

    const now = performance.now()
    const deltaSeconds = Math.min((now - this.lastFrameTime) / 1000, 0.06)
    this.lastFrameTime = now

    this.earthGroup.rotation.y += NORMAL_SPIN_SPEED * this.spinFactor(now) * deltaSeconds
    this.stars.rotation.y += 0.006 * deltaSeconds

    this.viewGroup.rotation.x +=
      (this.targetRotationX - this.viewGroup.rotation.x) * 0.08
    this.viewGroup.rotation.y +=
      (this.targetRotationY - this.viewGroup.rotation.y) * 0.08

    this.viewGroup.updateMatrixWorld(true)

    const width = this.container.clientWidth
    const height = this.container.clientHeight
    this.frameCallbacks.forEach(callback => callback(now, width, height))
    this.renderer.render(this.scene, this.camera)
  }

  dispose() {
    this.disposed = true
    cancelAnimationFrame(this.animationId)
    this.resizeObserver.disconnect()

    this.scene.traverse(object => {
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

    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}
