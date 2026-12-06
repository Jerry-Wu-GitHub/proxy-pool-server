"""
默认常量。

集中定义项目路径、服务端口、大模型调用参数以及代理数据相关的通用常量。
所有常量都可以通过同名环境变量覆盖，具体见 :mod:`app.config`。
"""

from pathlib import Path

# 项目根目录（backend 目录）
PROJECT_ROOT: Path = Path(__file__).resolve().parent.parent

# 前端构建产物目录
DEFAULT_FRONTEND_DIST_DIR: Path = PROJECT_ROOT.parent / "frontend" / "dist"

# 前端主页文件
DEFAULT_INDEX_PATH: Path = DEFAULT_FRONTEND_DIST_DIR / "index.html"

# HTTP 服务
DEFAULT_HOST: str = "0.0.0.0"
DEFAULT_PORT: int = 7860

# 大模型（OpenAI 兼容协议）
DEFAULT_LLM_BASE_URL: str = "https://api.deepseek.com"
DEFAULT_LLM_MODEL: str = "deepseek-flash"
DEFAULT_LLM_REQUEST_TIMEOUT: float = 120.0
DEFAULT_LLM_MAX_TOOL_ROUNDS: int = 3

# 代理查询
DEFAULT_PROXY_QUERY_LIMIT: int = 5000
MAX_PROXY_QUERY_LIMIT: int = 10000

# 代理池并发：默认值比 proxy_pool 更保守，避免后台检测占满 CPU 影响页面响应
DEFAULT_PROXY_CHECK_CONCURRENCY: int = 20
DEFAULT_PROXY_ENRICH_CONCURRENCY: int = 6

# 代理池数据库文件名（与 proxy_pool 保持一致）
PROXY_DATABASE_FILENAME: str = "proxy-pool.db"

# 响应时间直方图的区间边界（毫秒）
LATENCY_BUCKET_BOUNDARIES: tuple[float, ...] = (
    0,
    100,
    200,
    300,
    500,
    800,
    1200,
    2000,
)
