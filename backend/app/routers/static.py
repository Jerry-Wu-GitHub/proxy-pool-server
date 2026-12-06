"""
静态文件路由。

托管前端构建产物，并为 ``GET /`` 返回数据大屏主页。

这里直接同步读取磁盘文件再交给 Response，避免在代理池高并发检测时
与应用共享的线程池争抢资源。
"""

import mimetypes
from pathlib import Path

from fastapi import APIRouter, HTTPException
from fastapi.responses import Response
from starlette import status

from ..common import get_config

router = APIRouter(tags=["Dashboard Page"])

_TEXT_TYPES = {"text/html", "text/css", "application/javascript", "text/javascript"}


def _file_response(target: Path) -> Response:
    """读取文件并构造响应。"""
    try:
        content = target.read_bytes()
    except OSError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="文件读取失败。",
        ) from error

    media_type, _ = mimetypes.guess_type(target.name)
    media_type = media_type or "application/octet-stream"
    if media_type in _TEXT_TYPES:
        media_type = f"{media_type}; charset=utf-8"

    headers = {
        "Cache-Control": (
            "no-cache"
            if target.suffix in {".html", ""}
            else "public, max-age=86400"
        )
    }
    return Response(content=content, media_type=media_type, headers=headers)


@router.get("/", status_code=status.HTTP_200_OK, include_in_schema=False)
async def serve_index() -> Response:
    """返回数据大屏主页。"""
    index_path = get_config().index_path
    if not index_path.exists() or not index_path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="前端尚未构建，请先在 frontend 目录执行 `npm run build`。",
        )
    return _file_response(index_path)


@router.get("/{file_path:path}", status_code=status.HTTP_200_OK, include_in_schema=False)
async def serve_static(file_path: str) -> Response:
    """
    返回前端构建产物中的静态文件。

    Args:
        file_path: 相对 ``frontend/dist`` 的文件路径。
    """
    dist_dir = get_config().frontend_dist_dir.resolve()
    target = (dist_dir / file_path).resolve()

    if dist_dir not in target.parents and target != dist_dir:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="文件不存在。",
        )

    if not target.exists() or not target.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="文件不存在。",
        )

    return _file_response(target)
