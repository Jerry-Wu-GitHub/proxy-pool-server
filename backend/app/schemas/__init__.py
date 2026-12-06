"""
业务数据模型。
"""

from .base import ApiResponse, BaseSchema, ErrorResponse
from .chat import ChatMessage, ChatRequest, ProxyFilters
from .proxy import IpInfoSchema, ProxySchema, ProxyStatusSchema

__all__ = [
    "ApiResponse",
    "BaseSchema",
    "ChatMessage",
    "ChatRequest",
    "ErrorResponse",
    "IpInfoSchema",
    "ProxyFilters",
    "ProxySchema",
    "ProxyStatusSchema",
]
