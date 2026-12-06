"""
全局单例对象。

提供配置、HTTP 客户端与大模型聊天服务的统一访问入口。
"""

from functools import lru_cache
from typing import TYPE_CHECKING

from httpx import AsyncClient, Timeout
from proxy_pool import ProxyPipeline

from .config import Config

if TYPE_CHECKING:
    from .services.ai_chat import AIChatService


@lru_cache(maxsize=1)
def get_config() -> Config:
    """获取全局唯一的 :class:`Config` 实例。"""
    return Config()


@lru_cache(maxsize=1)
def get_http_client() -> AsyncClient:
    """获取全局唯一的大模型 HTTP 客户端。"""
    config = get_config()
    timeout = Timeout(
        connect=10.0,
        read=config.llm_request_timeout,
        write=30.0,
        pool=10.0,
    )
    return AsyncClient(timeout=timeout)


@lru_cache(maxsize=1)
def get_proxy_pipeline() -> ProxyPipeline:
    """获取全局唯一的代理池管道，使用更保守的并发配置。"""
    from .services.proxy_checker import CachedSSLHttpBin

    config = get_config()
    return ProxyPipeline(
        checkers=[CachedSSLHttpBin()],
        check_concurrency=max(1, config.proxy_check_concurrency),
        enrich_concurrency=max(1, config.proxy_enrich_concurrency),
    )


@lru_cache(maxsize=1)
def get_ai_chat_service() -> "AIChatService":
    """获取全局唯一的 :class:`AIChatService` 实例。"""
    from .services.ai_chat import AIChatService

    return AIChatService(config=get_config(), client=get_http_client())


async def close_http_client() -> None:
    """关闭全局 HTTP 客户端并清理缓存。"""
    if get_http_client.cache_info().currsize:
        client = get_http_client()
        await client.aclose()
    get_http_client.cache_clear()
    get_ai_chat_service.cache_clear()


__all__ = [
    "close_http_client",
    "get_ai_chat_service",
    "get_config",
    "get_http_client",
    "get_proxy_pipeline",
]
