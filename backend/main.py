"""
应用入口。

创建 FastAPI 应用，挂载路由与统一异常处理，并启动 HTTP 服务。
"""

import logging

import uvicorn
from fastapi import FastAPI, HTTPException, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app import lifespan
from app.common import get_config
from app.routers import get_router
from app.schemas.base import ErrorResponse

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)

logger = logging.getLogger(__name__)


app = FastAPI(
    title="Proxy Pool Server",
    description="全球代理节点数据大屏与 AI 分析助手",
    version="1.0.0",
    lifespan=lifespan,
)

app.include_router(get_router())


@app.exception_handler(HTTPException)
async def http_exception_handler(
    _: Request,
    exception: HTTPException,
) -> JSONResponse:
    """
    把 HTTP 异常转换为统一错误响应。

    Args:
        _: 当前请求。
        exception: FastAPI 抛出的 HTTP 异常。

    Returns:
        统一格式的 JSON 错误响应。
    """
    error_code = (
        "BAD_REQUEST"
        if exception.status_code < 500
        else "UPSTREAM_ERROR"
    )
    payload = ErrorResponse(
        code=error_code,
        message=str(exception.detail),
    )
    return JSONResponse(
        status_code=exception.status_code,
        content=payload.model_dump(by_alias=True),
    )


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(
    _: Request,
    exception: RequestValidationError,
) -> JSONResponse:
    """把请求参数校验错误转换为统一错误响应。"""
    payload = ErrorResponse(
        code="INVALID_REQUEST",
        message="请求参数校验失败",
        details={"errors": jsonable_encoder(exception.errors())},
    )
    return JSONResponse(
        status_code=422,
        content=payload.model_dump(by_alias=True),
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(
    request: Request,
    exception: Exception,
) -> JSONResponse:
    """记录并返回统一的服务器内部错误响应。"""
    logger.exception("未处理的异常：%s %s", request.method, request.url.path)
    payload = ErrorResponse(
        code="INTERNAL_ERROR",
        message="服务器内部错误",
    )
    return JSONResponse(
        status_code=500,
        content=payload.model_dump(by_alias=True),
    )


if __name__ == "__main__":
    config = get_config()
    uvicorn.run(
        "main:app",
        host=config.host,
        port=config.port,
        reload=False,
    )
