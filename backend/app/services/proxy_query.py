"""
代理查询服务。

封装 :mod:`proxy_pool` 的查询能力，并补充响应时间范围筛选、
存活时长读取与前端所需的序列化结构。
"""

import asyncio
import sqlite3
import statistics
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Iterable, Mapping, Optional

from proxy_pool.data_models import Proxy
from starlette.datastructures import QueryParams

from ..common import get_config, get_proxy_pipeline
from ..constants import (
    DEFAULT_PROXY_QUERY_LIMIT,
    LATENCY_BUCKET_BOUNDARIES,
    MAX_PROXY_QUERY_LIMIT,
    PROXY_DATABASE_FILENAME,
)
from ..schemas.proxy import IpInfoSchema, ProxySchema, ProxyStatusSchema


class ProxyQueryError(ValueError):
    """代理查询参数不合法时抛出的异常。"""


@dataclass(slots=True)
class ProxyQuery:
    """一次代理查询的全部参数。"""

    filters: dict[str, Any] = field(
        default_factory=dict,
        metadata={"description": "透传给 proxy_pool 的筛选字段"},
    )
    limit: int = field(
        default=DEFAULT_PROXY_QUERY_LIMIT,
        metadata={"description": "最多返回的代理数量"},
    )
    sort_by: Optional[str] = field(
        default=None,
        metadata={"description": "排序字段，None 表示按检测时间倒序"},
    )
    descending: bool = field(
        default=False,
        metadata={"description": "是否逆序排序"},
    )
    min_response_time_ms: Optional[float] = field(
        default=None,
        metadata={"description": "最小响应时间（毫秒）"},
    )
    max_response_time_ms: Optional[float] = field(
        default=None,
        metadata={"description": "最大响应时间（毫秒）"},
    )


# 允许透传给 proxy_pool.get_proxies 的筛选字段
_ALLOWED_FILTER_KEYS: frozenset[str] = frozenset(
    {
        "scheme",
        "schemes",
        "host",
        "hosts",
        "ip",
        "ips",
        "port",
        "ports",
        "anonymity",
        "anonymity_level",
        "anonymity_levels",
        "reachable",
        "usable",
        "country",
        "countries",
        "country_code",
        "country_codes",
        "region",
        "regions",
        "region_code",
        "region_codes",
        "city",
        "cities",
        "zip_code",
        "zip",
        "zips",
        "zip_codes",
        "isp",
        "isps",
        "carrier",
        "carriers",
        "asn",
        "asns",
    }
)

_SORT_ALIASES: dict[str, str] = {
    "sortby": "sort_by",
    "sort": "sort_by",
    "sort_by": "sort_by",
}

_LIMIT_KEYS = {"limit", "size", "page_size", "pagesize"}

_MIN_TIME_KEYS = {"min_response_time_ms", "minresponsetimems"}
_MAX_TIME_KEYS = {"max_response_time_ms", "maxresponsetimems"}

_ALIVE_CACHE_SECONDS = 15.0
_alive_cache: tuple[float, dict[tuple[str, int, str], tuple[Optional[float], Optional[float]]]] | None = None
_alive_executor = ThreadPoolExecutor(
    max_workers=1,
    thread_name_prefix="alive-db",
)


def _parse_float(value: str, name: str) -> float:
    try:
        return float(value)
    except (TypeError, ValueError) as error:
        raise ProxyQueryError(f"{name} 必须是数字，收到 {value!r}") from error


def _parse_bool(value: str, name: str) -> bool:
    normalized = str(value).strip().lower()
    if normalized in {"1", "true", "yes", "y", "on"}:
        return True
    if normalized in {"0", "false", "no", "n", "off"}:
        return False
    raise ProxyQueryError(f"{name} 必须是布尔值，收到 {value!r}")


def parse_proxy_query(query_params: QueryParams) -> ProxyQuery:
    """
    解析 HTTP 查询参数为 :class:`ProxyQuery`。

    Args:
        query_params: FastAPI 的 ``request.query_params``，支持重复键。

    Returns:
        归一化后的查询参数。

    Raises:
        ProxyQueryError: 参数名或参数值不合法。
    """
    filters: dict[str, list[str]] = {}
    limit = get_config().proxy_query_limit
    sort_by: Optional[str] = None
    descending = False
    min_time: Optional[float] = None
    max_time: Optional[float] = None

    for raw_key, raw_value in query_params.multi_items():
        key = str(raw_key).strip()
        lowered = key.lower()

        if lowered in _LIMIT_KEYS:
            try:
                limit = int(raw_value)
            except (TypeError, ValueError) as error:
                raise ProxyQueryError(f"limit 必须是整数，收到 {raw_value!r}") from error
            if limit < 0:
                raise ProxyQueryError("limit 不能为负数")
            limit = min(limit, MAX_PROXY_QUERY_LIMIT)
            continue

        if lowered in _SORT_ALIASES:
            sort_by = str(raw_value).strip() or None
            continue

        if lowered == "order":
            descending = str(raw_value).strip().lower() in {"desc", "descending"}
            continue

        if lowered == "descending":
            descending = _parse_bool(raw_value, "descending")
            continue

        if lowered in _MIN_TIME_KEYS:
            min_time = _parse_float(raw_value, "min_response_time_ms")
            continue

        if lowered in _MAX_TIME_KEYS:
            max_time = _parse_float(raw_value, "max_response_time_ms")
            continue

        if lowered not in _ALLOWED_FILTER_KEYS:
            raise ProxyQueryError(f"不支持的查询参数：{key}")

        filters.setdefault(lowered, []).append(str(raw_value))

    if min_time is not None and max_time is not None and min_time > max_time:
        raise ProxyQueryError("min_response_time_ms 不能大于 max_response_time_ms")

    return ProxyQuery(
        filters=filters,
        limit=limit,
        sort_by=sort_by,
        descending=descending,
        min_response_time_ms=min_time,
        max_response_time_ms=max_time,
    )


async def fetch_proxies(
    query: ProxyQuery,
    *,
    apply_limit: bool = True,
) -> tuple[list[Proxy], int]:
    """
    执行代理查询。

    Args:
        query: 查询参数。
        apply_limit: 是否按 ``query.limit`` 截断返回结果。

    Returns:
        ``(符合条件且已截断的代理列表, 截断前的总数)``。

    Raises:
        ProxyQueryError: 查询参数不被 proxy_pool 接受。
    """
    try:
        pipeline = get_proxy_pipeline()
        await pipeline.start()
        proxies = await pipeline.get_proxies(
            limit=None,
            sort_by=query.sort_by,
            descending=query.descending,
            **query.filters,
        )
    except (TypeError, ValueError) as error:
        raise ProxyQueryError(str(error)) from error

    filtered = [
        proxy
        for proxy in proxies
        if _match_response_time(
            proxy,
            query.min_response_time_ms,
            query.max_response_time_ms,
        )
    ]
    total = len(filtered)
    if apply_limit:
        filtered = filtered[: query.limit]
    return filtered, total


def _match_response_time(
    proxy: Proxy,
    min_time: Optional[float],
    max_time: Optional[float],
) -> bool:
    """判断代理响应时间是否落在指定区间内。"""
    if min_time is None and max_time is None:
        return True

    latency = proxy.status.response_time_ms if proxy.status else None
    if latency is None:
        return False
    if min_time is not None and latency < min_time:
        return False
    if max_time is not None and latency > max_time:
        return False
    return True


def _read_alive_times_sync(
    path: Path,
) -> dict[tuple[str, int, str], tuple[Optional[float], Optional[float]]]:
    """同步读取数据库中的首次/最近可用时间。"""
    if not path.exists():
        return {}

    connection = sqlite3.connect(str(path), timeout=5.0)
    try:
        cursor = connection.execute(
            "SELECT host, port, scheme, first_seen_at, last_seen_at FROM proxies"
        )
        return {
            (row[0], int(row[1]), str(row[2])): (row[3], row[4])
            for row in cursor.fetchall()
        }
    except sqlite3.Error:
        return {}
    finally:
        connection.close()


async def load_alive_times() -> dict[
    tuple[str, int, str],
    tuple[Optional[float], Optional[float]],
]:
    """读取代理存活时间表，带短时缓存。"""
    global _alive_cache

    now = time.time()
    if _alive_cache is not None and now - _alive_cache[0] < _ALIVE_CACHE_SECONDS:
        return _alive_cache[1]

    path = get_config().data_dir / PROXY_DATABASE_FILENAME
    loop = asyncio.get_running_loop()
    mapping = await loop.run_in_executor(
        _alive_executor,
        _read_alive_times_sync,
        path,
    )
    _alive_cache = (now, mapping)
    return mapping


def serialize_proxies(
    proxies: Iterable[Proxy],
    alive_times: Mapping[
        tuple[str, int, str],
        tuple[Optional[float], Optional[float]],
    ],
) -> list[ProxySchema]:
    """将 proxy_pool 的数据模型转换为 API Schema。"""
    result: list[ProxySchema] = []
    for proxy in proxies:
        status = None
        if proxy.status is not None:
            first_seen, last_seen = alive_times.get(
                (proxy.host, proxy.port, proxy.scheme.value),
                (None, None),
            )
            status = ProxyStatusSchema(
                reachable=proxy.status.reachable,
                usable=proxy.status.usable,
                response_time_ms=proxy.status.response_time_ms,
                anonymity_level=(
                    proxy.status.anonymity_level.value
                    if proxy.status.anonymity_level is not None
                    else None
                ),
                checked_at=proxy.status.checked_at,
                first_seen_at=first_seen,
                last_seen_at=last_seen,
            )

        metadata = None
        info = proxy.metadata
        if info is not None:
            metadata = IpInfoSchema(
                ip=info.ip,
                country=info.country,
                country_code=info.country_code,
                region=info.region,
                region_code=info.region_code,
                city=info.city,
                zip_code=info.zip_code,
                latitude=info.lat,
                longitude=info.lon,
                carrier=info.carrier,
                isp=info.isp,
                asn=info.asn,
                updated_at=info.updated_at,
            )

        result.append(
            ProxySchema(
                host=proxy.host,
                port=proxy.port,
                scheme=proxy.scheme.value,
                status=status,
                metadata=metadata,
            )
        )
    return result


def latency_bucket_labels() -> list[str]:
    """生成响应时间直方图的区间标签。"""
    labels: list[str] = []
    boundaries = LATENCY_BUCKET_BOUNDARIES
    for index in range(len(boundaries) - 1):
        labels.append(f"{int(boundaries[index])}–{int(boundaries[index + 1])}ms")
    labels.append(f">{int(boundaries[-1])}ms")
    return labels


def latency_bucket_index(latency: float) -> int:
    """返回响应时间所在的区间下标。"""
    for index in range(len(LATENCY_BUCKET_BOUNDARIES) - 1):
        if latency < LATENCY_BUCKET_BOUNDARIES[index + 1]:
            return index
    return len(LATENCY_BUCKET_BOUNDARIES) - 1


def compute_statistics(proxies: Iterable[Proxy]) -> dict[str, Any]:
    """
    计算代理集合的聚合统计。

    供 AI 工具与后端起点的统计逻辑复用。
    """
    proxy_list = list(proxies)
    now = time.time()

    latencies = [
        proxy.status.response_time_ms
        for proxy in proxy_list
        if proxy.status is not None
        and proxy.status.response_time_ms is not None
    ]

    country_map: dict[str, dict[str, Any]] = {}
    scheme_counts: dict[str, int] = {}
    anonymity_counts: dict[str, int] = {
        "elite": 0,
        "anonymous": 0,
        "transparent": 0,
        "unknown": 0,
    }
    bucket_counts = [0] * len(latency_bucket_labels())

    for proxy in proxy_list:
        scheme_counts[proxy.scheme.value] = scheme_counts.get(proxy.scheme.value, 0) + 1

        anonymity = (
            proxy.status.anonymity_level.value
            if proxy.status is not None and proxy.status.anonymity_level is not None
            else "unknown"
        )
        anonymity_counts[anonymity] = anonymity_counts.get(anonymity, 0) + 1

        if proxy.status is not None and proxy.status.response_time_ms is not None:
            bucket_counts[latency_bucket_index(proxy.status.response_time_ms)] += 1

        info = proxy.metadata
        country_key = None
        country_name = "未知"
        if info is not None:
            country_key = info.country_code or info.country
            country_name = info.country or info.country_code or "未知"
        if country_key:
            entry = country_map.setdefault(
                country_key,
                {
                    "country_code": country_key,
                    "country_name": country_name,
                    "count": 0,
                    "latency_total": 0.0,
                    "latency_count": 0,
                },
            )
            entry["count"] += 1
            if proxy.status is not None and proxy.status.response_time_ms is not None:
                entry["latency_total"] += proxy.status.response_time_ms
                entry["latency_count"] += 1

    countries = sorted(
        (
            {
                "country_code": entry["country_code"],
                "country_name": entry["country_name"],
                "count": entry["count"],
                "avg_response_time_ms": (
                    round(entry["latency_total"] / entry["latency_count"], 1)
                    if entry["latency_count"]
                    else None
                ),
            }
            for entry in country_map.values()
        ),
        key=lambda item: item["count"],
        reverse=True,
    )

    return {
        "total": len(proxy_list),
        "country_count": len(country_map),
        "avg_response_time_ms": round(statistics.fmean(latencies), 1) if latencies else None,
        "median_response_time_ms": round(statistics.median(latencies), 1) if latencies else None,
        "scheme_distribution": scheme_counts,
        "anonymity_distribution": anonymity_counts,
        "latency_buckets": {
            label: count for label, count in zip(latency_bucket_labels(), bucket_counts)
        },
        "top_countries": countries[:20],
    }
