/**
 * Mermaid 图表渲染。
 *
 * Mermaid 体积较大，这里按需动态加载：只有回答里真的出现 Mermaid
 * 代码块时才加载并初始化。
 */

let mermaidInstance = null
let sequence = 0

async function getMermaid() {
  if (mermaidInstance) {
    return mermaidInstance
  }
  const module = await import('mermaid')
  mermaidInstance = module.default
  mermaidInstance.initialize({
    startOnLoad: false,
    securityLevel: 'loose',
    theme: 'dark',
    fontFamily: "'Segoe UI', 'Microsoft YaHei', sans-serif",
  })
  return mermaidInstance
}

export async function renderMermaidBlocks(rootElement) {
  if (!rootElement || !rootElement.querySelector('.mermaid-block')) {
    return
  }

  const mermaid = await getMermaid()
  const blocks = rootElement.querySelectorAll('.mermaid-block')
  for (const block of blocks) {
    if (block.dataset.rendered === 'true') {
      continue
    }
    const source = block.querySelector('.mermaid-source')?.textContent || ''
    const canvas = block.querySelector('.mermaid-canvas')
    if (!canvas || !source.trim()) {
      continue
    }

    try {
      sequence += 1
      const renderId = `mermaid-render-${Date.now()}-${sequence}`
      const { svg } = await mermaid.render(renderId, source)
      canvas.innerHTML = svg
      const svgElement = canvas.querySelector('svg')
      if (svgElement) {
        svgElement.removeAttribute('height')
        svgElement.style.maxWidth = '100%'
        svgElement.style.height = 'auto'
      }
      block.dataset.rendered = 'true'
    } catch (error) {
      console.warn('Mermaid 渲染失败:', error)
      canvas.innerHTML = '<div class="mermaid-placeholder">Mermaid 图表渲染失败</div>'
      block.dataset.rendered = 'true'
    }
  }
}
