"""
代理检测器扩展。

proxy_pool 默认每次检测都会创建新的 httpx 客户端，而 httpx 会为每个
客户端重新构建 SSL Context（解析 certifi 证书包）。在大量代理并发
检测时，这会持续占用事件循环，拖慢同一进程内的 Web API。

这里复用同一个 SSL Context，显著降低每次检测的 CPU 开销。
"""

import ssl
from typing import ClassVar

import certifi
from httpx import AsyncClient
from proxy_pool.checkers import HttpBin
from proxy_pool.data_models import Proxy

_shared_ssl_context: ssl.SSLContext | None = None


def get_shared_ssl_context() -> ssl.SSLContext:
    """获取进程内共享的 SSL Context。"""
    global _shared_ssl_context
    if _shared_ssl_context is None:
        _shared_ssl_context = ssl.create_default_context(cafile=certifi.where())
    return _shared_ssl_context


class CachedSSLHttpBin(HttpBin):
    """复用 SSL Context 的 httpbin 检测器。"""

    id: ClassVar[str] = "HTTP_BIN"

    def _proxy_client(self, proxy: Proxy) -> AsyncClient:
        """创建经由代理发送请求的客户端，复用 SSL Context。"""
        return AsyncClient(
            proxy=str(proxy.url),
            timeout=self._timeout,
            follow_redirects=True,
            trust_env=False,
            verify=get_shared_ssl_context(),
        )
