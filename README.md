---
license: Apache License 2.0
tags:
  - 代理池
  - 数据可视化
  - FastAPI
  - Vue
  - Three.js
---

# 全球代理节点数据大屏

> 基于 [`proxy-pool`](https://github.com/Jerry-Wu-GitHub/proxy-pool) 的代理池服务器：后端持续采集、检测、补全公开代理，前端用三维地球与统计图表实时呈现全球节点分布，并内置可调用数据库工具的 AI 分析助手。

## 功能特性

- **代理采集与维护**：内置 30+ 公开代理数据源，采集 → 检测 → 情报补全全异步流水线运行；单个采集器或检测器异常会自动重试或切换，不影响整体。
- **代理信息补全**：检测连通性、可用性、响应时间与匿名级别；补全国家、地区、城市、经纬度、ISP、ASN 等 IP 情报，并持久化到 SQLite。
- **查询 API**：支持按协议、国家、匿名级别、响应时间等条件筛选，并按响应时间、存活时长、匿名级别等字段排序，可组合多条件查询。
- **数据大屏**：左侧核心指标与交互式图表，中间三维地球，右侧 AI 对话，三栏可拖动分界条调整宽度。
- **三维地球可视化**：Three.js 渲染自转地球与流动星空，代理按经纬度绘制为光点，颜色随响应时间由绿到红连续渐变；支持拖动旋转、滚轮缩放与同国家节点密度聚合。
- **AI 分析助手**：接入任意 OpenAI 兼容大模型，通过 Function Calling 调用 `query_proxies` / `proxy_statistics` 工具查询代理数据；支持 Markdown 与 Mermaid 流式渲染。
- **自动同步**：前端每 60 秒自动拉取最新数据，也可通过顶部栏按钮手动刷新。

## 技术栈

| 层次 | 技术 |
| --- | --- |
| 后端 | Python 3.12、FastAPI、Uvicorn、Pydantic、httpx、aiosqlite |
| 代理池 | 子模块 `backend/proxy_pool`（asyncio 异步流水线） |
| 前端 | Vue 3、Vite、Three.js、ECharts、markdown-it、highlight.js、mermaid |
| 存储 | SQLite（`backend/data/proxy-pool.db`） |
| AI | OpenAI 兼容 Chat Completions 接口 + 工具调用 |

## 工作原理

```text
公开代理数据源
      │
      ▼
┌────────────┐   ┌───────────┐   ┌───────────┐
│ Collectors │──▶│ Checkers  │──▶│ Enrichers │
│  并发采集   │   │  并发检测  │   │  情报补全  │
└────────────┘   └───────────┘   └───────────┘
      │                │                │
      └────────────────┴────────────────┘
                       ▼
              SQLite（proxies / ip_info）
                       │
                       ▼
            FastAPI /api/v1（查询 / 刷新 / AI 对话）
                       │
                       ▼
       Vue 数据大屏（统计图表 / 三维地球 / AI 对话）
```

代理池在应用启动时自动运行，并在后台持续采集与检测；API 查询直接读取当前代理池数据，AI 助手则通过工具调用执行同样的查询与统计逻辑。

## 快速开始

### 环境要求

- Python **3.12+**
- Node.js **20+** 与 npm
- Git（用于拉取子模块）
- 支持 WebGL 的现代浏览器（三维地球需要）

### 获取代码

```bash
git clone --recurse-submodules https://github.com/Jerry-Wu-GitHub/proxy-pool-server.git
cd proxy-pool-server
```

如果已经克隆但未初始化子模块：

```bash
git submodule update --init --recursive
```

### 配置

在 `backend` 目录创建 `.env`（参考 `app/constants.py` 中的默认值）：

```dotenv
HOST=127.0.0.1
PORT=7860

LLM_BASE_URL=https://api.deepseek.com
LLM_API_KEY=sk-your-key
LLM_MODEL=deepseek-flash

# 可选：自建 httpbin 地址，默认使用 https://httpbin.org/
# HTTP_BIN_BASE_URL=http://127.0.0.1:8080/
```

- `LLM_API_KEY` 必填，否则 AI 对话会返回未配置提示；其余配置均有默认值。
- `.env` 已被忽略，请勿提交到仓库。

### 启动后端

```bash
cd backend
python -m venv .venv

# Windows PowerShell
.venv\Scripts\Activate.ps1
# macOS / Linux
# source .venv/bin/activate

pip install -r requirements.txt
python main.py
```

服务默认监听 `http://127.0.0.1:7860`。首次启动后代理池需要一段时间采集和检测，页面数据会逐步充实。

### 前端开发

```bash
cd frontend
npm install
npm run dev
```

访问 `http://127.0.0.1:5173`。开发服务器会把 `/api` 代理到 `http://127.0.0.1:7860`。

### 生产构建（由后端托管）

```bash
cd frontend
npm install
npm run build
```

构建产物输出到 `frontend/dist`，后端会自动托管主页与静态资源。启动后端后访问 `http://127.0.0.1:7860/` 即可。

### Docker

仓库根目录的 `Dockerfile` 会安装 Node.js、构建前端、安装后端依赖并启动服务：

```bash
docker build -t proxy-pool-server .
docker run -p 7860:7860 \
  -e LLM_API_KEY=sk-your-key \
  -e LLM_BASE_URL=https://api.deepseek.com \
  -e LLM_MODEL=deepseek-flash \
  proxy-pool-server
```

> 容器内请保持 `HOST=0.0.0.0`（默认值），否则端口无法从宿主机访问。代理池数据可通过挂载 `/home/user/app/backend/data` 持久化。

## 配置项

后端配置优先读取环境变量（`backend/.env`），未设置时使用默认值。

| 环境变量 | 默认值 | 说明 |
| --- | --- | --- |
| `HOST` | `0.0.0.0` | HTTP 服务监听地址 |
| `PORT` | `7860` | HTTP 服务监听端口 |
| `FRONTEND_DIST_DIR` | `../frontend/dist` | 前端构建产物目录 |
| `INDEX_PATH` | `<FRONTEND_DIST_DIR>/index.html` | 前端主页文件 |
| `DATA_DIR` | `./data` | 代理池持久化目录（SQLite 文件位于其下） |
| `LLM_BASE_URL` | `https://api.deepseek.com` | 大模型 OpenAI 兼容接口基础地址 |
| `LLM_API_KEY` | 空 | 大模型 API Key，必填 |
| `LLM_MODEL` | `deepseek-flash` | 大模型名称 |
| `LLM_REQUEST_TIMEOUT` | `120` | 大模型请求超时时间（秒） |
| `LLM_MAX_TOOL_ROUNDS` | `3` | 单轮对话最多执行工具调用的轮数 |
| `PROXY_QUERY_LIMIT` | `5000` | 单次代理查询默认最大返回条数（上限 10000） |
| `PROXY_CHECK_CONCURRENCY` | `20` | 代理检测并发数 |
| `PROXY_ENRICH_CONCURRENCY` | `6` | IP 情报补全并发数 |

代理池相关变量（`PROXY_TTL`、`IP_CACHE_TTL`、`CHECK_TIMEOUT`、各数据源 `*_BASE_URL` 等）透传给 `proxy_pool` 子模块，详见其 [README](backend/proxy_pool/README.md)。

## API

后端统一前缀为 `/api/v1`，响应外壳为：

```json
{
  "data": {},
  "meta": {}
}
```

错误响应统一为：

```json
{
  "code": "BAD_REQUEST",
  "message": "错误说明",
  "details": null,
  "requestId": null
}
```

### `GET /api/v1/proxies`

查询代理节点，查询参数与 `proxy_pool.get_proxies` 基本一致，可重复传入多个值。

| 参数 | 说明 |
| --- | --- |
| `schemes` / `scheme` | 协议：`http`、`https`、`socks4`、`socks5` |
| `anonymity` / `anonymity_level` / `anonymity_levels` | 匿名级别：`elite`、`anonymous`、`transparent` |
| `country` / `country_code` / `countries` / `country_codes` | 国家或地区名称、代码 |
| `region` / `region_code` / `city` / `zip_code` | 地区、城市、邮编 |
| `isp` / `carrier` / `asn` | 运营商、ASN |
| `host` / `ip` / `port` | 主机、IP、端口 |
| `reachable` / `usable` | 是否可达 / 可用，默认只返回可用代理 |
| `min_response_time_ms` / `max_response_time_ms` | 响应时间区间（毫秒） |
| `sort_by` / `sort` / `sortby` | 排序字段，如 `response_time`、`alive_time`、`anonymity`、`checked_at` |
| `order=asc\|desc` / `descending` | 排序方向，默认升序 |
| `limit` / `size` / `page_size` | 返回条数，默认 5000，最大 10000 |

示例：

```bash
curl "http://127.0.0.1:7860/api/v1/proxies?schemes=http&schemes=socks5&country_codes=US&country_codes=JP&max_response_time_ms=2000&sort_by=response_time&limit=100"
```

响应示例（字段为小驼峰）：

```json
{
  "data": [
    {
      "host": "8.8.8.8",
      "port": 8000,
      "scheme": "https",
      "status": {
        "reachable": true,
        "usable": true,
        "responseTimeMs": 300,
        "anonymityLevel": "transparent",
        "checkedAt": 1796580605.01,
        "firstSeenAt": 1796500000.0,
        "lastSeenAt": 1796580605.01
      },
      "metadata": {
        "ip": "8.8.8.8",
        "country": "United States",
        "countryCode": "US",
        "region": "California",
        "regionCode": "CA",
        "city": "Mountain View",
        "zipCode": "94043",
        "latitude": 37.4056,
        "longitude": -122.0775,
        "carrier": null,
        "isp": "Google LLC",
        "asn": "AS15169",
        "updatedAt": 1796580000.0
      }
    }
  ],
  "meta": {
    "total": 1,
    "returned": 1,
    "timestamp": 1796580605.01
  }
}
```

### `POST /api/v1/proxies/refresh`

确保代理池管道正在运行，并返回当前状态。前端随后重新调用查询接口即可获取最新数据。

```json
{
  "data": {
    "running": true,
    "collector_count": 33
  },
  "meta": {
    "timestamp": 1796580605.01
  }
}
```

### `POST /api/v1/chat`

与 AI 助手对话，返回 OpenAI 格式的 SSE 流（`text/event-stream`）。

请求体：

```json
{
  "messages": [
    { "role": "user", "content": "哪些国家的节点平均响应时间最低？" }
  ],
  "filters": {
    "schemes": ["http", "https"],
    "anonymityLevels": ["elite"],
    "countryCodes": ["US", "JP"],
    "minResponseTimeMs": 0,
    "maxResponseTimeMs": 2000
  }
}
```

- `messages`：按时间排序的对话历史，1～60 条。
- `filters`：当前大屏筛选条件，可选；AI 查询时会沿用这些条件。

响应为若干 OpenAI `ChatCompletionChunk` 的 `data:` 行，结束时发送 `data: [DONE]`。AI 可调用以下工具：

| 工具 | 作用 |
| --- | --- |
| `query_proxies` | 按条件查询代理节点明细 |
| `proxy_statistics` | 统计总数、国家数量、平均/中位响应时间、协议与匿名分布等 |

### 静态资源

- `GET /`：前端数据大屏主页。
- `GET /assets/...` 等：`frontend/dist` 下的构建产物。

## 项目结构

```text
proxy-pool-server/
├── backend/
│   ├── app/                 # FastAPI 应用
│   │   ├── routers/         # api.py（数据接口）、static.py（静态托管）
│   │   ├── schemas/         # 请求 / 响应模型
│   │   ├── services/        # 查询、AI 对话、工具调用、检测器扩展
│   │   ├── config.py        # 环境变量与全局配置
│   │   ├── constants.py     # 默认常量
│   │   └── common.py        # 全局单例
│   ├── proxy_pool/          # 代理池子模块（采集 / 检测 / 补全 / 持久化）
│   ├── data/                # 运行时 SQLite 数据（自动生成）
│   ├── main.py              # 应用入口
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/      # 布局、统计、图表、三维地球、AI 对话
│   │   ├── three/           # Three.js 场景与地球渲染
│   │   ├── utils/           # 筛选、统计、图表配置、Markdown 渲染
│   │   └── api/             # 后端 API 客户端
│   └── package.json
├── docs/                    # 设计与需求文档（本地）
├── Dockerfile
└── README.md
```

## 说明与限制

- 采集的是公开代理，稳定性与可用率取决于数据源，请自行评估合规与使用风险。
- 首次启动后需要等待代理池采集与检测，数据量会随时间增长；可观察后端日志了解进度。
- 内置检测器依赖 httpbin 风格的接口，若默认站点不可达，可通过 `HTTP_BIN_BASE_URL` 指向自建服务。
- 大模型接口需支持 OpenAI 兼容协议与工具调用；部分模型不支持工具时会自动降级为普通对话。
- 三维地球需要浏览器启用 WebGL，否则会显示降级提示。

## 许可

主体项目遵循 Apache License 2.0；`backend/proxy_pool` 子模块遵循其自身的 [MIT 许可](backend/proxy_pool/LICENSE)。
