"""
代理池服务器应用包。

负责应用生命周期：启动代理池管道、释放全局资源。
"""

from contextlib import asynccontextmanager
from typing import AsyncIterator

from fastapi import FastAPI

from .common import close_http_client, get_proxy_pipeline


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    """应用启动时启动代理池，关闭时停止并释放连接。"""
    pipeline = get_proxy_pipeline()
    await pipeline.start()
    try:
        yield
    finally:
        await pipeline.aclose()
        await close_http_client()


__all__ = ["lifespan"]
