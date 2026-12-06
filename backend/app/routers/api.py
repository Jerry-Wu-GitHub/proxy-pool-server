"""
数据 API 路由。

提供代理查询接口与 AI 对话接口。
"""

import json
import time
from collections.abc import AsyncIterator

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse
from starlette import status

from ..common import get_ai_chat_service, get_proxy_pipeline
from ..schemas.base import ApiResponse
from ..schemas.chat import ChatRequest
from ..schemas.proxy import ProxySchema
from ..services.proxy_query import (
    ProxyQueryError,
    fetch_proxies,
    load_alive_times,
    parse_proxy_query,
    serialize_proxies,
)

router = APIRouter(prefix="/api/v1", tags=["Proxy Pool"])


@router.get(
    "/proxies",
    status_code=status.HTTP_200_OK,
    response_model=ApiResponse[list[ProxySchema]],
)
async def list_proxies(request: Request) -> ApiResponse[list[ProxySchema]]:
    """
    查询代理池中的代理节点。

    查询参数与 ``proxy_pool.get_proxies`` 保持一致，并额外支持
    ``min_response_time_ms`` / ``max_response_time_ms`` 响应时间区间筛选。

    Returns:
        统一响应外壳，``data`` 为代理列表，``meta.total`` 为筛选后总数。
    """
    try:
        query = parse_proxy_query(request.query_params)
        proxies, total = await fetch_proxies(query)
    except ProxyQueryError as error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(error),
        ) from error

    alive_times = await load_alive_times()
    data = serialize_proxies(proxies, alive_times)
    return ApiResponse(
        data=data,
        meta={
            "total": total,
            "returned": len(data),
            "timestamp": time.time(),
        },
    )


@router.post(
    "/proxies/refresh",
    status_code=status.HTTP_200_OK,
    response_model=ApiResponse[dict[str, object]],
)
async def refresh_proxies() -> ApiResponse[dict[str, object]]:
    """
    确保代理池管道正在运行，并返回刷新确认。

    代理池在后台持续采集与检测，前端随后重新调用查询接口即可拿到最新数据。
    """
    pipeline = get_proxy_pipeline()
    await pipeline.start()
    return ApiResponse(
        data={
            "running": pipeline.running,
            "collector_count": len(pipeline.collectors),
        },
        meta={"timestamp": time.time()},
    )


@router.post(
    "/chat",
    status_code=status.HTTP_200_OK,
)
async def chat(request: ChatRequest) -> StreamingResponse:
    """
    与 AI 助手对话，返回 OpenAI 格式的 SSE 流。

    流中的每个 ``data`` 行都是一个 OpenAI ChatCompletionChunk；遇到工具
    调用时同样以增量块的形式下发，结束后发送 ``data: [DONE]``。
    """
    service = get_ai_chat_service()

    async def event_stream() -> AsyncIterator[str]:
        async for chunk in service.stream(request.messages, request.filters):
            payload = json.dumps(chunk, ensure_ascii=False)
            yield f"data: {payload}\n\n"
        yield "data: [DONE]\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
