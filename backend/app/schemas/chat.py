"""
AI 对话数据模型。

定义对话消息、前端筛选上下文与聊天请求体。
"""

from typing import Literal, Optional

from pydantic import Field

from .base import BaseSchema


class ChatMessage(BaseSchema):
    """一条对话消息。"""

    role: Literal["system", "user", "assistant"] = Field(
        description="消息角色：system / user / assistant",
    )

    content: str = Field(
        description="消息文本内容",
        min_length=0,
        max_length=16000,
    )


class ProxyFilters(BaseSchema):
    """前端数据大屏当前生效的筛选条件。"""

    schemes: Optional[list[str]] = Field(
        description="选中的代理协议列表，为空表示不限制",
        default=None,
    )

    anonymity_levels: Optional[list[str]] = Field(
        description="选中的匿名级别列表，为空表示不限制",
        default=None,
    )

    country_codes: Optional[list[str]] = Field(
        description="选中的国家或地区代码列表，为空表示不限制",
        default=None,
    )

    min_response_time_ms: Optional[float] = Field(
        description="最小响应时间（毫秒），为空表示不限制",
        default=None,
        ge=0,
    )

    max_response_time_ms: Optional[float] = Field(
        description="最大响应时间（毫秒），为空表示不限制",
        default=None,
        ge=0,
    )


class ChatRequest(BaseSchema):
    """AI 对话请求。"""

    messages: list[ChatMessage] = Field(
        description="按时间顺序排列的对话历史，最后一条通常是用户提问",
        min_length=1,
        max_length=60,
    )

    filters: Optional[ProxyFilters] = Field(
        description="前端当前的筛选条件，供 AI 查询数据时参考",
        default=None,
    )
