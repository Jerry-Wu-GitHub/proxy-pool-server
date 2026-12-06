"""
全局配置。

定义 :class:`Config` 数据类，并通过 :func:`get_config` 提供全局单例。
所有配置项优先读取环境变量（支持项目根目录下的 ``.env``），未设置时
回退到 :mod:`app.constants` 中的默认值。
"""

import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, TypeVar

from dotenv import load_dotenv

from .constants import (
    DEFAULT_FRONTEND_DIST_DIR,
    DEFAULT_HOST,
    DEFAULT_INDEX_PATH,
    DEFAULT_LLM_BASE_URL,
    DEFAULT_LLM_MAX_TOOL_ROUNDS,
    DEFAULT_LLM_MODEL,
    DEFAULT_LLM_REQUEST_TIMEOUT,
    DEFAULT_PORT,
    DEFAULT_PROXY_CHECK_CONCURRENCY,
    DEFAULT_PROXY_ENRICH_CONCURRENCY,
    DEFAULT_PROXY_QUERY_LIMIT,
    PROJECT_ROOT,
)

load_dotenv(PROJECT_ROOT / ".env")


EnvValue = TypeVar("EnvValue")


def getenv(
    name: str,
    default: EnvValue,
    convert: Callable[[str], EnvValue] | None = None,
    *,
    ignore_exception: bool = True,
) -> EnvValue:
    """
    读取并转换环境变量。

    Args:
        name: 环境变量名。
        default: 环境变量缺失或转换失败时使用的默认值。
        convert: 将字符串转换为目标类型的函数。
        ignore_exception: 转换失败时是否回退到默认值。

    Returns:
        转换后的环境变量值或默认值。
    """
    value: str | None = os.getenv(name)
    if not value:
        return default

    if convert is not None:
        try:
            return convert(value)
        except Exception:
            if ignore_exception:
                return default
            raise

    return value  # type: ignore[return-value]


def str2bool(value: str) -> bool:
    """
    将字符串解析为布尔值。

    ``1`` / ``true`` / ``yes`` / ``on``（大小写不敏感）视为真。
    """
    return value.strip().lower() in {"1", "true", "yes", "on"}


def str2path(value: str) -> Path:
    """将字符串解析为展开 ``~`` 的绝对路径。"""
    return Path(value).expanduser().resolve()


@dataclass(frozen=True)
class Config:
    """项目全局配置，只读。"""

    host: str = field(
        default=getenv("HOST", DEFAULT_HOST),
        metadata={"description": "HTTP 服务监听地址"},
    )

    port: int = field(
        default=getenv("PORT", DEFAULT_PORT, int),
        metadata={"description": "HTTP 服务监听端口"},
    )

    frontend_dist_dir: Path = field(
        default=getenv("FRONTEND_DIST_DIR", DEFAULT_FRONTEND_DIST_DIR, str2path),
        metadata={"description": "前端构建产物目录"},
    )

    index_path: Path = field(
        default=getenv("INDEX_PATH", DEFAULT_INDEX_PATH, str2path),
        metadata={"description": "前端主页文件路径"},
    )

    data_dir: Path = field(
        default=getenv("DATA_DIR", Path("./data").resolve(), str2path),
        metadata={"description": "代理池持久化数据目录"},
    )

    llm_base_url: str = field(
        default=getenv("LLM_BASE_URL", DEFAULT_LLM_BASE_URL),
        metadata={"description": "大模型 OpenAI 兼容接口的基础地址"},
    )

    llm_api_key: str = field(
        default=getenv("LLM_API_KEY", ""),
        metadata={"description": "大模型 API Key"},
    )

    llm_model: str = field(
        default=getenv("LLM_MODEL", DEFAULT_LLM_MODEL),
        metadata={"description": "大模型名称"},
    )

    llm_request_timeout: float = field(
        default=getenv("LLM_REQUEST_TIMEOUT", DEFAULT_LLM_REQUEST_TIMEOUT, float),
        metadata={"description": "大模型请求超时时间（秒）"},
    )

    llm_max_tool_rounds: int = field(
        default=getenv("LLM_MAX_TOOL_ROUNDS", DEFAULT_LLM_MAX_TOOL_ROUNDS, int),
        metadata={"description": "单轮对话最多执行工具调用的轮数"},
    )

    proxy_query_limit: int = field(
        default=getenv("PROXY_QUERY_LIMIT", DEFAULT_PROXY_QUERY_LIMIT, int),
        metadata={"description": "单次代理查询的默认最大返回条数"},
    )

    proxy_check_concurrency: int = field(
        default=getenv(
            "PROXY_CHECK_CONCURRENCY",
            DEFAULT_PROXY_CHECK_CONCURRENCY,
            int,
        ),
        metadata={"description": "代理池检测并发数"},
    )

    proxy_enrich_concurrency: int = field(
        default=getenv(
            "PROXY_ENRICH_CONCURRENCY",
            DEFAULT_PROXY_ENRICH_CONCURRENCY,
            int,
        ),
        metadata={"description": "代理池情报补全并发数"},
    )
