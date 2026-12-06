"""
统一响应与错误模型。

所有业务 Schema 继承 :class:`BaseSchema`，自动完成下划线字段到小驼峰
JSON 的转换。
"""

from typing import Any, Generic, Optional, TypeVar

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel


class BaseSchema(BaseModel):
    """所有业务 Schema 的公共基类，统一驼峰转换与全局规则。"""

    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        extra="forbid",
    )


class ErrorResponse(BaseSchema):
    """统一错误响应模型。"""

    code: str = Field(
        description="业务错误码，语义化字符串，如 UNAUTHORIZED"
    )

    message: str = Field(
        description="人类可读的错误提示文案"
    )

    details: Optional[dict[str, Any]] = Field(
        description="附加详情，存放扩展上下文",
        default=None,
    )

    request_id: Optional[str] = Field(
        description="请求追踪ID",
        default=None,
    )


Data = TypeVar("Data")


class ApiResponse(BaseSchema, Generic[Data]):
    """统一响应外壳模型。"""

    data: Optional[Data] = Field(
        description="业务数据",
        default=None,
    )

    meta: Optional[dict[str, Any]] = Field(
        description="元数据",
        default=None,
    )
