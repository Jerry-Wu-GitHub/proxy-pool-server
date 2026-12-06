/**
 * 三维地球引擎。
 *
 * 组合基础场景与节点层，向 Vue 组件暴露简单接口。
 */

import { GlobeNodes } from './globeNodes'
import { GlobeScene } from './globeScene'

export class GlobeEngine {
  constructor(container) {
    this.scene = new GlobeScene(container)
    this.nodes = new GlobeNodes(this.scene)
    this.scene.addFrameCallback((now, width, height) => {
      this.nodes.update(now, width, height)
    })
  }

  setProxies(proxies) {
    this.nodes.setProxies(proxies)
  }

  onHover(callback) {
    this.nodes.onHover = callback
  }

  resize() {
    this.scene.resize()
  }

  dispose() {
    this.nodes.dispose()
    this.scene.dispose()
  }
}
