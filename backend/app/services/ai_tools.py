"""
AI 工具定义与执行器。

大模型通过 Function Calling 查询代理池数据库，本模块负责声明工具
并向模型返回结构化结果。
"""

import json
import time
from typing import Any

from .proxy_query import (
    ProxyQuery,
    ProxyQueryError,
    compute_statistics,
    fetch_proxies,
    load_alive_times,
    serialize_proxies,
)

_FILTER_PROPERTIES: dict[str, Any] = {
    "schemes": {
        "type": "array",
        "items": {
            "type": "string",
            "enum": ["http", "https", "socks4", "socks5"],
        },
        "description": "代理协议列表，例如 ['http', 'socks5']",
    },
    "country_codes": {
        "type": "array",
        "items": {"type": "string"},
        "description": "国家或地区代码列表，例如 ['US', 'JP']",
    },
    "anonymity_levels": {
        "type": "array",
        "items": {
            "type": "string",
            "enum": ["elite", "anonymous", "transparent"],
        },
        "description": "匿名级别列表",
    },
    "min_response_time_ms": {
        "type": "number",
        "minimum": 0,
        "description": "最小响应时间（毫秒）",
    },
    "max_response_time_ms": {
        "type": "number",
        "minimum": 0,
        "description": "最大响应时间（毫秒）",
    },
}

TOOL_DEFINITIONS: list[dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "query_proxies",
            "description": (
                "按条件查询代理池中的可用代理节点，返回节点地址、协议、"
                "响应时间、匿名级别、国家、经纬度与存活信息。"
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    **_FILTER_PROPERTIES,
                    "limit": {
                        "type": "integer",
                        "minimum": 1,
                        "maximum": 200,
                        "description": "最多返回的节点数量，默认 30",
                    },
                    "sort_by": {
                        "type": "string",
                        "enum": [
                            "response_time",
                            "alive_time",
                            "anonymity",
                            "checked_at",
                            "first_seen_at",
                            "last_seen_at",
                            "host",
                            "port",
                        ],
                        "description": "排序字段，默认 response_time",
                    },
                    "descending": {
                        "type": "boolean",
                        "description": "是否降序，默认 false",
                    },
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "proxy_statistics",
            "description": (
                "统计满足条件的代理节点总体情况：总数、国家数量、"
                "平均/中位响应时间、协议分布、匿名级别分布、"
                "响应时间区间分布与国家排名。"
            ),
            "parameters": {
                "type": "object",
                "properties": _FILTER_PROPERTIES,
            },
        },
    },
]


def _build_query(arguments: dict[str, Any], *, with_limit: bool) -> ProxyQuery:
    """从工具参数构建代理查询对象。"""
    filters: dict[str, Any] = {}
    for key in ("schemes", "country_codes", "anonymity_levels"):
        value = arguments.get(key)
        if value:
            filters[key] = value

    limit = 30
    if with_limit:
        try:
            limit = int(arguments.get("limit") or 30)
        except (TypeError, ValueError):
            limit = 30
        limit = max(1, min(limit, 200))

    sort_by = arguments.get("sort_by") or "response_time"
    descending = bool(arguments.get("descending", False))

    return ProxyQuery(
        filters=filters,
        limit=limit,
        sort_by=str(sort_by),
        descending=descending,
        min_response_time_ms=_optional_float(arguments.get("min_response_time_ms")),
        max_response_time_ms=_optional_float(arguments.get("max_response_time_ms")),
    )


def _optional_float(value: Any) -> float | None:
    """把工具参数转换为可选浮点数。"""
    if value is None or value == "":
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _brief_proxy(proxy_schema: Any) -> dict[str, Any]:
    """从序列化后的代理中提取给模型阅读的精简字段。"""
    metadata = proxy_schema.metadata
    status = proxy_schema.status
    return {
        "endpoint": f"{proxy_schema.host}:{proxy_schema.port}",
        "scheme": proxy_schema.scheme,
        "response_time_ms": status.response_time_ms if status else None,
        "anonymity_level": status.anonymity_level if status else None,
        "country": metadata.country if metadata else None,
        "country_code": metadata.country_code if metadata else None,
        "city": metadata.city if metadata else None,
        "latitude": metadata.latitude if metadata else None,
        "longitude": metadata.longitude if metadata else None,
        "isp": metadata.isp if metadata else None,
        "asn": metadata.asn if metadata else None,
        "first_seen_at": status.first_seen_at if status else None,
        "last_seen_at": status.last_seen_at if status else None,
    }


async def execute_tool(name: str, arguments_json: str) -> str:
    """
    执行一个工具调用。

    Args:
        name: 工具名称。
        arguments_json: 模型给出的 JSON 参数。

    Returns:
        可直接作为 ``tool`` 消息内容使用的 JSON 字符串。
    """
    try:
        arguments = json.loads(arguments_json) if arguments_json else {}
    except json.JSONDecodeError:
        return json.dumps({"error": "工具参数不是合法的 JSON"}, ensure_ascii=False)

    if not isinstance(arguments, dict):
        return json.dumps({"error": "工具参数必须是 JSON 对象"}, ensure_ascii=False)

    try:
        if name == "query_proxies":
            return await _run_query_tool(arguments)
        if name == "proxy_statistics":
            return await _run_statistics_tool(arguments)
    except ProxyQueryError as error:
        return json.dumps({"error": str(error)}, ensure_ascii=False)
    except Exception as error:  # noqa: BLE001 - 工具错误需要返回给模型
        return json.dumps({"error": f"查询失败：{error}"}, ensure_ascii=False)

    return json.dumps({"error": f"未知工具：{name}"}, ensure_ascii=False)


async def _run_query_tool(arguments: dict[str, Any]) -> str:
    """执行节点查询工具。"""
    query = _build_query(arguments, with_limit=True)
    proxies, total = await fetch_proxies(query)
    alive_times = await load_alive_times()
    serialized = serialize_proxies(proxies, alive_times)
    items = [_brief_proxy(schema) for schema in serialized]
    payload = {
        "total": total,
        "returned": len(items),
        "proxies": items,
    }
    return json.dumps(payload, ensure_ascii=False)


async def _run_statistics_tool(arguments: dict[str, Any]) -> str:
    """执行统计工具。"""
    query = _build_query(arguments, with_limit=False)
    proxies, total = await fetch_proxies(query, apply_limit=False)
    statistics = compute_statistics(proxies)
    statistics["total"] = total

    alive_times = await load_alive_times()
    now = time.time()
    alive_values = []
    for proxy in proxies:
        first_seen = alive_times.get(
            (proxy.host, proxy.port, proxy.scheme.value),
            (None, None),
        )[0]
        if first_seen is not None:
            alive_values.append(max(0.0, now - first_seen))
    if alive_values:
        statistics["avg_alive_seconds"] = round(
            sum(alive_values) / len(alive_values),
            1,
        )

    return json.dumps(statistics, ensure_ascii=False)
