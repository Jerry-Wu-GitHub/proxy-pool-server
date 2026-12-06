/**
 * Markdown 渲染。
 *
 * 使用 markdown-it 将文本转换为 HTML，代码块通过 highlight.js 高亮；
 * Mermaid 代码块输出占位容器，挂载后再由 mermaid 渲染为 SVG。
 * 关闭原始 HTML，避免远程内容注入。
 */

import MarkdownIt from 'markdown-it'
import hljs from 'highlight.js/lib/core'
import bash from 'highlight.js/lib/languages/bash'
import css from 'highlight.js/lib/languages/css'
import javascript from 'highlight.js/lib/languages/javascript'
import json from 'highlight.js/lib/languages/json'
import markdownLanguage from 'highlight.js/lib/languages/markdown'
import python from 'highlight.js/lib/languages/python'
import sql from 'highlight.js/lib/languages/sql'
import typescript from 'highlight.js/lib/languages/typescript'
import xml from 'highlight.js/lib/languages/xml'
import yaml from 'highlight.js/lib/languages/yaml'

import 'highlight.js/styles/github-dark.css'

hljs.registerLanguage('bash', bash)
hljs.registerLanguage('css', css)
hljs.registerLanguage('javascript', javascript)
hljs.registerLanguage('js', javascript)
hljs.registerLanguage('json', json)
hljs.registerLanguage('markdown', markdownLanguage)
hljs.registerLanguage('python', python)
hljs.registerLanguage('py', python)
hljs.registerLanguage('sql', sql)
hljs.registerLanguage('typescript', typescript)
hljs.registerLanguage('ts', typescript)
hljs.registerLanguage('html', xml)
hljs.registerLanguage('xml', xml)
hljs.registerLanguage('yaml', yaml)
hljs.registerLanguage('yml', yaml)

let markdown = null

function escapeHtml(text) {
  return String(text ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function highlightCode(code, language) {
  try {
    if (language && hljs.getLanguage(language)) {
      return hljs.highlight(code, { language }).value
    }
    return hljs.highlightAuto(code).value
  } catch (error) {
    console.warn('代码高亮失败:', error)
    return escapeHtml(code)
  }
}

function renderFence(tokens, index) {
  const token = tokens[index]
  const rawLanguage = token.info ? token.info.trim().split(/\s+/)[0] : ''
  const language = rawLanguage || 'text'

  if (language === 'mermaid') {
    return (
      '<div class="mermaid-block">' +
      '<div class="mermaid-header">MERMAID</div>' +
      `<pre class="mermaid-source">${escapeHtml(token.content)}</pre>` +
      '<div class="mermaid-canvas">' +
      '<div class="mermaid-placeholder">图表将在回答完成后渲染</div>' +
      '</div>' +
      '</div>\n'
    )
  }

  const highlighted = highlightCode(token.content, rawLanguage)
  return (
    '<pre><code class="hljs' +
    (rawLanguage ? ` language-${escapeHtml(rawLanguage)}` : '') +
    `">${highlighted}</code></pre>\n`
  )
}

function getMarkdown() {
  if (markdown) {
    return markdown
  }
  markdown = new MarkdownIt({
    html: false,
    linkify: true,
    breaks: true,
    typographer: false,
  })
  markdown.renderer.rules.fence = renderFence
  return markdown
}

export function renderMarkdownToHtml(text) {
  if (!text) {
    return ''
  }
  return getMarkdown().render(String(text))
}
