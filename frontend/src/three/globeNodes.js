/**
 * 地球节点层。
 *
 * 节点按国家分组，再按 5° × 5° 经纬网格统计密度：
 * 同一国家内，网格内节点数超过阈值时才合并；合并采用类似哈夫曼树的方式，
 * 每次取距离最近的两个节点聚合，直到网格密度不超过阈值。
 * 聚合节点坐标为其内部所有节点坐标的平均值。
 */

import * as THREE from 'three'

import { latencyColorRgb } from '@/utils/latencyColor'

const NODE_ALTITUDE = 1.014
const DENSITY_CELL_DEGREES = 5
const DENSITY_THRESHOLD = 10

function latLonToVector3(latitude, longitude, radius = NODE_ALTITUDE) {
  const phi = ((90 - latitude) * Math.PI) / 180
  const theta = ((longitude + 180) * Math.PI) / 180
  return new THREE.Vector3(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta),
  )
}

class MinHeap {
  constructor() {
    this.items = []
  }

  get size() {
    return this.items.length
  }

  push(item) {
    const items = this.items
    items.push(item)
    let index = items.length - 1
    while (index > 0) {
      const parent = (index - 1) >> 1
      if (items[parent].distance <= items[index].distance) {
        break
      }
      ;[items[parent], items[index]] = [items[index], items[parent]]
      index = parent
    }
  }

  pop() {
    const items = this.items
    if (!items.length) {
      return null
    }
    const top = items[0]
    const last = items.pop()
    if (items.length && last) {
      items[0] = last
      let index = 0
      while (true) {
        const left = index * 2 + 1
        const right = left + 1
        let smallest = index
        if (left < items.length && items[left].distance < items[smallest].distance) {
          smallest = left
        }
        if (right < items.length && items[right].distance < items[smallest].distance) {
          smallest = right
        }
        if (smallest === index) {
          break
        }
        ;[items[smallest], items[index]] = [items[index], items[smallest]]
        index = smallest
      }
    }
    return top
  }
}

export class GlobeNodes {
  constructor(scene) {
    this.scene = scene
    this.canvas = scene.renderer.domElement
    this.entries = []
    this.clusters = []
    this.visibleClusters = []
    this.onHover = null
    this.lastClusterAt = 0

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: {
          value: Math.min(window.devicePixelRatio || 1, 2),
        },
      },
      vertexShader: `
        attribute float pointSize;
        attribute vec3 nodeColor;
        uniform float uPixelRatio;
        varying vec3 vColor;
        void main() {
          vColor = nodeColor;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = pointSize * uPixelRatio * (3.2 / max(0.6, -mvPosition.z));
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        void main() {
          vec2 centered = gl_PointCoord - vec2(0.5);
          float distanceToCenter = length(centered);
          if (distanceToCenter > 0.5) {
            discard;
          }
          float alpha = smoothstep(0.5, 0.06, distanceToCenter);
          vec3 color = mix(vec3(1.0), vColor, smoothstep(0.0, 0.28, distanceToCenter));
          gl_FragColor = vec4(color, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    })

    this.geometry = new THREE.BufferGeometry()
    this.points = new THREE.Points(this.geometry, this.material)
    this.points.frustumCulled = false
    this.points.renderOrder = 2
    scene.earthGroup.add(this.points)

    this.bindEvents()
  }

  setProxies(proxies) {
    const list = Array.isArray(proxies) ? proxies : []
    const nowSeconds = Date.now() / 1000
    this.entries = list
      .filter(proxy => {
        const latitude = proxy?.metadata?.latitude
        const longitude = proxy?.metadata?.longitude
        return Number.isFinite(latitude) && Number.isFinite(longitude)
      })
      .map(proxy => {
        const latitude = Number(proxy.metadata.latitude)
        const longitude = Number(proxy.metadata.longitude)
        const firstSeenAt = proxy.status?.firstSeenAt
        return {
          proxy,
          lat: latitude,
          lon: longitude,
          localPosition: latLonToVector3(latitude, longitude),
          countryCode:
            proxy.metadata.countryCode ||
            proxy.metadata.country ||
            'UNKNOWN',
          countryName:
            proxy.metadata.country ||
            proxy.metadata.countryCode ||
            '未知',
          latency:
            proxy.status?.responseTimeMs === null ||
            proxy.status?.responseTimeMs === undefined
              ? null
              : Number(proxy.status.responseTimeMs),
          aliveSeconds:
            firstSeenAt === null ||
            firstSeenAt === undefined ||
            firstSeenAt === 0
              ? null
              : Math.max(0, nowSeconds - firstSeenAt),
        }
      })

    this.clusters = this.buildClusters()
    this.buildGeometry()
    this.lastClusterAt = 0
    this.recluster(this.canvas.clientWidth, this.canvas.clientHeight)
  }

  buildClusters() {
    const countryGroups = new Map()
    this.entries.forEach(entry => {
      const group = countryGroups.get(entry.countryCode)
      if (group) {
        group.push(entry)
      } else {
        countryGroups.set(entry.countryCode, [entry])
      }
    })

    const result = []
    countryGroups.forEach(entries => {
      const cells = new Map()
      entries.forEach(entry => {
        const cellKey = `${Math.floor((entry.lat + 90) / DENSITY_CELL_DEGREES)}|${Math.floor((entry.lon + 180) / DENSITY_CELL_DEGREES)}`
        const bucket = cells.get(cellKey)
        if (bucket) {
          bucket.push(this.createCluster(entry))
        } else {
          cells.set(cellKey, [this.createCluster(entry)])
        }
      })
      cells.forEach(items => {
        this.mergeDense(items).forEach(cluster => result.push(cluster))
      })
    })

    return result
  }

  createCluster(entry) {
    const latency = entry.latency
    const aliveSeconds = entry.aliveSeconds
    const cluster = {
      countryCode: entry.countryCode,
      countryName: entry.countryName,
      count: 1,
      positionSum: entry.localPosition.clone(),
      latencyTotal: latency === null ? 0 : latency,
      latencyCount: latency === null ? 0 : 1,
      latencyMin: latency,
      latencyMax: latency,
      aliveTotal: aliveSeconds === null ? 0 : aliveSeconds,
      aliveCount: aliveSeconds === null ? 0 : 1,
      proxies: [entry.proxy],
      active: true,
    }
    cluster.center = cluster.positionSum.clone()
    return cluster
  }

  mergeClusters(left, right) {
    const count = left.count + right.count
    const positionSum = left.positionSum.clone().add(right.positionSum)
    let latencyMin = left.latencyMin
    if (
      right.latencyMin !== null &&
      (latencyMin === null || right.latencyMin < latencyMin)
    ) {
      latencyMin = right.latencyMin
    }
    let latencyMax = left.latencyMax
    if (
      right.latencyMax !== null &&
      (latencyMax === null || right.latencyMax > latencyMax)
    ) {
      latencyMax = right.latencyMax
    }

    const cluster = {
      countryCode: left.countryCode,
      countryName: left.countryName,
      count,
      positionSum,
      latencyTotal: left.latencyTotal + right.latencyTotal,
      latencyCount: left.latencyCount + right.latencyCount,
      latencyMin,
      latencyMax,
      aliveTotal: left.aliveTotal + right.aliveTotal,
      aliveCount: left.aliveCount + right.aliveCount,
      proxies: left.proxies.concat(right.proxies),
      active: true,
    }
    cluster.center = positionSum.clone().divideScalar(count)
    return cluster
  }

  mergeDense(items) {
    if (items.length <= DENSITY_THRESHOLD) {
      return items
    }

    const heap = new MinHeap()
    const pushPair = (left, right) => {
      const deltaX = left.center.x - right.center.x
      const deltaY = left.center.y - right.center.y
      const deltaZ = left.center.z - right.center.z
      heap.push({
        distance: deltaX * deltaX + deltaY * deltaY + deltaZ * deltaZ,
        left,
        right,
      })
    }

    for (let i = 0; i < items.length; i += 1) {
      for (let j = i + 1; j < items.length; j += 1) {
        pushPair(items[i], items[j])
      }
    }

    const active = new Set(items)
    while (active.size > DENSITY_THRESHOLD && heap.size) {
      const pair = heap.pop()
      if (!pair) {
        break
      }
      const { left, right } = pair
      if (!active.has(left) || !active.has(right)) {
        continue
      }
      active.delete(left)
      active.delete(right)
      left.active = false
      right.active = false
      const merged = this.mergeClusters(left, right)
      active.add(merged)
      active.forEach(other => {
        if (other !== merged) {
          pushPair(merged, other)
        }
      })
    }

    return [...active]
  }

  buildGeometry() {
    this.geometry?.dispose()
    const capacity = Math.max(this.clusters.length, 1)
    this.positionArray = new Float32Array(capacity * 3)
    this.colorArray = new Float32Array(capacity * 3)
    this.sizeArray = new Float32Array(capacity)

    this.geometry = new THREE.BufferGeometry()
    this.geometry.setAttribute(
      'position',
      new THREE.BufferAttribute(this.positionArray, 3),
    )
    this.geometry.setAttribute(
      'nodeColor',
      new THREE.BufferAttribute(this.colorArray, 3),
    )
    this.geometry.setAttribute(
      'pointSize',
      new THREE.BufferAttribute(this.sizeArray, 1),
    )
    this.geometry.setDrawRange(0, 0)
    this.points.geometry = this.geometry
  }

  update(now, width, height) {
    if (now - this.lastClusterAt < 90) {
      return
    }
    this.lastClusterAt = now
    this.recluster(width, height)
  }

  recluster(width, height) {
    if (!this.clusters.length || !width || !height) {
      this.visibleClusters = []
      this.geometry.setDrawRange(0, 0)
      return
    }

    const camera = this.scene.camera
    const cameraDirection = camera.position.clone().normalize()
    const worldPosition = new THREE.Vector3()
    const facing = new THREE.Vector3()
    const projected = new THREE.Vector3()
    const visible = []

    this.clusters.forEach(cluster => {
      const position = cluster.position || new THREE.Vector3()
      position.copy(cluster.center).normalize().multiplyScalar(NODE_ALTITUDE)
      cluster.position = position

      worldPosition.copy(position).applyMatrix4(this.scene.earthGroup.matrixWorld)
      facing.copy(worldPosition).normalize()
      if (facing.dot(cameraDirection) <= 0.03) {
        cluster.visible = false
        return
      }

      projected.copy(worldPosition).project(camera)
      const screenX = (projected.x * 0.5 + 0.5) * width
      const screenY = (-projected.y * 0.5 + 0.5) * height
      if (
        screenX < -60 ||
        screenX > width + 60 ||
        screenY < -60 ||
        screenY > height + 60
      ) {
        cluster.visible = false
        return
      }

      cluster.screenX = screenX
      cluster.screenY = screenY
      cluster.visible = true
      visible.push(cluster)
    })

    this.visibleClusters = visible
    this.writeGeometry(visible)
  }

  writeGeometry(clusters) {
    const color = new THREE.Color()
    clusters.forEach((cluster, index) => {
      const position = cluster.position
      this.positionArray[index * 3] = position.x
      this.positionArray[index * 3 + 1] = position.y
      this.positionArray[index * 3 + 2] = position.z

      const averageLatency = cluster.latencyCount
        ? cluster.latencyTotal / cluster.latencyCount
        : null
      cluster.averageLatency = averageLatency
      cluster.averageAliveSeconds = cluster.aliveCount
        ? cluster.aliveTotal / cluster.aliveCount
        : null

      if (averageLatency === null) {
        color.set(0x7b8ba3)
      } else {
        const [red, green, blue] = latencyColorRgb(averageLatency)
        color.setRGB(red, green, blue)
      }
      cluster.color = `#${color.getHexString()}`

      this.colorArray[index * 3] = color.r
      this.colorArray[index * 3 + 1] = color.g
      this.colorArray[index * 3 + 2] = color.b

      this.sizeArray[index] = 4.6 + Math.log2(cluster.count + 1) * 2.3
    })

    this.geometry.setDrawRange(0, clusters.length)
    this.geometry.getAttribute('position').needsUpdate = true
    this.geometry.getAttribute('nodeColor').needsUpdate = true
    this.geometry.getAttribute('pointSize').needsUpdate = true
  }

  bindEvents() {
    this.canvas.addEventListener('pointermove', event => {
      if (this.scene.isDragging) {
        this.onHover?.(null)
        return
      }
      const rect = this.canvas.getBoundingClientRect()
      const x = event.clientX - rect.left
      const y = event.clientY - rect.top

      let nearest = null
      let nearestDistance = 18
      this.visibleClusters.forEach(cluster => {
        if (!cluster.position) {
          return
        }
        const distance = Math.hypot(cluster.screenX - x, cluster.screenY - y)
        if (distance < nearestDistance) {
          nearest = cluster
          nearestDistance = distance
        }
      })

      if (nearest) {
        this.onHover?.(nearest, { x, y })
      } else {
        this.onHover?.(null)
      }
    })

    this.canvas.addEventListener('pointerleave', () => {
      this.onHover?.(null)
    })
  }

  dispose() {
    this.geometry?.dispose()
    this.material.dispose()
    this.scene.earthGroup.remove(this.points)
    this.clusters = []
    this.visibleClusters = []
    this.entries = []
  }
}
