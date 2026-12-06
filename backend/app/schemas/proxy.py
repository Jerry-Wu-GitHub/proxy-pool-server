"""
代理数据模型。

描述代理的身份字段、检测状态与 IP 情报。
"""

from typing import Optional

from pydantic import Field

from .base import BaseSchema


class ProxyStatusSchema(BaseSchema):
    """代理的检测状态。"""

    reachable: bool = Field(
        description="连通性：TCP 层是否可达",
    )

    usable: bool = Field(
        description="可用性：是否可以正常作为代理访问目标站点",
    )

    response_time_ms: Optional[float] = Field(
        description="响应时间（毫秒），为空表示尚未测量",
        default=None,
    )

    anonymity_level: Optional[str] = Field(
        description="匿名级别：elite / anonymous / transparent",
        default=None,
    )

    checked_at: float = Field(
        description="最近一次检测的 Unix 时间戳（秒）",
    )

    first_seen_at: Optional[float] = Field(
        description="首次检测可用的 Unix 时间戳（秒），用于计算存活时长",
        default=None,
    )

    last_seen_at: Optional[float] = Field(
        description="最近一次检测可用的 Unix 时间戳（秒）",
        default=None,
    )


class IpInfoSchema(BaseSchema):
    """代理出口 IP 的情报信息。"""

    ip: str = Field(
        description="出口 IP 地址",
    )

    country: Optional[str] = Field(
        description="国家或地区名称",
        default=None,
    )

    country_code: Optional[str] = Field(
        description="国家或地区代码（ISO 3166-1 alpha-2）",
        default=None,
    )

    region: Optional[str] = Field(
        description="省或州等一级行政区划名称",
        default=None,
    )

    region_code: Optional[str] = Field(
        description="省或州等一级行政区划代码",
        default=None,
    )

    city: Optional[str] = Field(
        description="城市名称",
        default=None,
    )

    zip_code: Optional[str] = Field(
        description="邮政编码",
        default=None,
    )

    latitude: Optional[float] = Field(
        description="纬度，用于三维地球定位",
        default=None,
    )

    longitude: Optional[float] = Field(
        description="经度，用于三维地球定位",
        default=None,
    )

    carrier: Optional[str] = Field(
        description="移动运营商",
        default=None,
    )

    isp: Optional[str] = Field(
        description="固网或宽带运营商",
        default=None,
    )

    asn: Optional[str] = Field(
        description="自治系统号",
        default=None,
    )

    updated_at: float = Field(
        description="情报更新 Unix 时间戳（秒）",
    )


class ProxySchema(BaseSchema):
    """单个代理节点。"""

    host: str = Field(
        description="主机名或 IP 地址",
    )

    port: int = Field(
        description="端口号",
    )

    scheme: str = Field(
        description="代理协议：http / https / socks4 / socks5",
    )

    status: Optional[ProxyStatusSchema] = Field(
        description="检测状态，为空表示尚未检测",
        default=None,
    )

    metadata: Optional[IpInfoSchema] = Field(
        description="出口 IP 的情报信息，为空表示尚未补全",
        default=None,
    )
