"""
路由聚合。
"""

from fastapi import APIRouter


def get_router() -> APIRouter:
    """构建并返回聚合后的根路由。"""
    from .api import router as api_router
    from .static import router as static_router

    router = APIRouter()
    router.include_router(api_router)
    router.include_router(static_router)
    return router


__all__ = ["get_router"]
