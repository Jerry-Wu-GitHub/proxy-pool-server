/**
 * 地球节点层。
 *
 * 将代理节点投影到屏幕，按国家与屏幕距离聚合为光点：
 * 视距越远聚合阈值越大；不同国家的节点永不合并。
 */

import * as THREE from 'three'

const NODE_ALTITUDE = 1.014
const MIN_LATENCY_SCALE = 350
const MAX_LATENCY_SCALE = 2200

function latLonToVector3(latitude, longitude, radius = NODE_ALTITUDE) {
  const phi = ((90 - latitude) * Math.PI) / 180
  const theta = ((longitude + 180) * Math.PI) / 180
  return new THREE.Vector3(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta),
  )
}

export class GlobeNodes {
  constructor(scene) {
    this.scene = scene
    this.canvas = scene.renderer.domElement
    this.entries = []
    this.clusters = []
    this.onHover = null
    this.lastClusterAt = 0
    this.latencyScale = MIN_LATENCY_SCALE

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
    this.entries = list
      .filter(proxy => {
        const latitude = proxy?.metadata?.latitude
        const longitude = proxy?.metadata?.longitude
        return Number.isFinite(latitude) && Number.isFinite(longitude)
      })
      .map(proxy => ({
        proxy,
        localPosition: latLonToVector3(
          Number(proxy.metadata.latitude),
          Number(proxy.metadata.longitude),
        ),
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
      }))

    this.latencyScale = this.computeLatencyScale()
    this.buildGeometry()
    this.lastClusterAt = 0
    this.recluster(this.canvas.clientWidth, this.canvas.clientHeight)
  }

  computeLatencyScale() {
    const latencies = this.entries
      .map(entry => entry.latency)
      .filter(value => value !== null)
      .sort((left, right) => left - right)
    if (!latencies.length) {
      return MIN_LATENCY_SCALE
    }
    const index = Math.min(
      latencies.length - 1,
      Math.floor(latencies.length * 0.9),
    )
    return Math.max(
      MIN_LATENCY_SCALE,
      Math.min(MAX_LATENCY_SCALE, latencies[index]),
    )
  }

  buildGeometry() {
    this.geometry?.dispose()
    const capacity = Math.max(this.entries.length, 1)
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
    if (!this.entries.length || !width || !height) {
      this.clusters = []
      this.geometry.setDrawRange(0, 0)
      return
    }

    const camera = this.scene.camera
    const cameraDirection = camera.position.clone().normalize()
    const cameraDistance = camera.position.z
    const mergeRadius = THREE.MathUtils.clamp(cameraDistance * 6, 13, 38)
    const buckets = new Map()
    const clusters = []

    const worldPosition = new THREE.Vector3()
    const projected = new THREE.Vector3()

    this.entries.forEach(entry => {
      worldPosition.copy(entry.localPosition).applyMatrix4(
        this.scene.earthGroup.matrixWorld,
      )
      if (worldPosition.clone().normalize().dot(cameraDirection) <= 0.03) {
        return
      }

      projected.copy(worldPosition).project(camera)
      const screenX = (projected.x * 0.5 + 0.5) * width
      const screenY = (-projected.y * 0.5 + 0.5) * height
      if (screenX < -40 || screenX > width + 40 || screenY < -40 || screenY > height + 40) {
        return
      }

      const cellX = Math.floor(screenX / mergeRadius)
      const cellY = Math.floor(screenY / mergeRadius)
      let cluster = null

      for (let offsetX = -1; offsetX <= 1 && !cluster; offsetX += 1) {
        for (let offsetY = -1; offsetY <= 1 && !cluster; offsetY += 1) {
          const bucketKey = `${entry.countryCode}|${cellX + offsetX}|${cellY + offsetY}`
          const candidate = buckets.get(bucketKey)
          if (!candidate) {
            continue
          }
          const deltaX = candidate.screenX - screenX
          const deltaY = candidate.screenY - screenY
          if (Math.hypot(deltaX, deltaY) <= mergeRadius) {
            cluster = candidate
          }
        }
      }

      if (!cluster) {
        cluster = {
          countryCode: entry.countryCode,
          countryName: entry.countryName,
          count: 0,
          screenX: 0,
          screenY: 0,
          latencyTotal: 0,
          latencyCount: 0,
          latencyMin: null,
          latencyMax: null,
          positionSum: new THREE.Vector3(),
          proxies: [],
        }
        buckets.set(`${entry.countryCode}|${cellX}|${cellY}`, cluster)
        clusters.push(cluster)
      }

      cluster.count += 1
      cluster.screenX += screenX
      cluster.screenY += screenY
      cluster.positionSum.add(entry.localPosition)
      cluster.proxies.push(entry.proxy)
      if (entry.latency !== null) {
        cluster.latencyTotal += entry.latency
        cluster.latencyCount += 1
        cluster.latencyMin =
          cluster.latencyMin === null
            ? entry.latency
            : Math.min(cluster.latencyMin, entry.latency)
        cluster.latencyMax =
          cluster.latencyMax === null
            ? entry.latency
            : Math.max(cluster.latencyMax, entry.latency)
      }
    })

    this.writeGeometry(clusters)
    this.clusters = clusters
  }

  writeGeometry(clusters) {
    const color = new THREE.Color()
    clusters.forEach((cluster, index) => {
      cluster.screenX /= cluster.count
      cluster.screenY /= cluster.count
      cluster.averageLatency = cluster.latencyCount
        ? cluster.latencyTotal / cluster.latencyCount
        : null

      const position = cluster.positionSum.clone()
      if (position.lengthSq() === 0) {
        return
      }
      position.normalize().multiplyScalar(NODE_ALTITUDE)
      cluster.position = position

      this.positionArray[index * 3] = position.x
      this.positionArray[index * 3 + 1] = position.y
      this.positionArray[index * 3 + 2] = position.z

      if (cluster.averageLatency === null) {
        color.set(0x7b8ba3)
      } else {
        const normalized = THREE.MathUtils.clamp(
          cluster.averageLatency / this.latencyScale,
          0,
          1,
        )
        const brightness =
          0.55 + Math.min(0.22, Math.log2(cluster.count + 1) * 0.035)
        color.setHSL(0.34 * (1 - normalized), 0.92, brightness)
      }
      cluster.color = `#${color.getHexString()}`

      this.colorArray[index * 3] = color.r
      this.colorArray[index * 3 + 1] = color.g
      this.colorArray[index * 3 + 2] = color.b

      this.sizeArray[index] =
        4.6 + Math.log2(cluster.count + 1) * 2.3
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
      this.clusters.forEach(cluster => {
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
    this.entries = []
  }
}
