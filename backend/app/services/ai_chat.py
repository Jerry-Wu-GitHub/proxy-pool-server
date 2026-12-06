"""
AI 对话服务。

将前端对话与筛选上下文转换为 OpenAI 兼容的流式请求，并在需要时执行
代理池查询工具，最终以 OpenAI SSE 数据块的形式返回给前端。
"""

import json
import time
from collections.abc import AsyncIterator, Sequence
from typing import Any, Optional

import httpx

from ..config import Config
from ..schemas.chat import ChatMessage, ProxyFilters
from .ai_tools import TOOL_DEFINITIONS, execute_tool


class UpstreamError(RuntimeError):
    """上游大模型调用失败。"""


class ToolsUnsupportedError(UpstreamError):
    """上游模型不支持工具调用。"""


_SYSTEM_PROMPT = """你是「全球代理节点数据大屏」的 AI 分析助手。

你的职责：
1. 根据用户的问题，优先调用 query_proxies / proxy_statistics 工具查询代理池数据库，再给出结论。
2. 不要编造数据。工具返回为空或字段缺失时，要如实说明查不到。
3. 回答使用简体中文，结构化表达，可以用 Markdown 列表、表格和 Mermaid 图表。
4. 涉及数字时给出具体数值与数据范围，避免只给模糊判断。

数据口径：
- response_time_ms 是检测到的响应时间，单位毫秒，越低越好。
- anonymity_level 为 elite / anonymous / transparent，匿名程度依次降低。
- first_seen_at / last_seen_at 是首次/最近检测可用的 Unix 时间戳（秒）。
- country / country_code / city / latitude / longitude 来自 IP 情报，坐标仅用于分布展示。
- 默认只查询可用代理（usable=true）。

当前数据大屏的筛选条件会随请求提供。除非用户明确要求查看全局或其他范围，
否则查询工具时应沿用这些筛选条件，使回答与屏幕上的数据一致。
"""


class AIChatService:
    """封装大模型流式对话与工具调用循环。"""

    def __init__(self, config: Config, client: httpx.AsyncClient) -> None:
        """
        Args:
            config: 项目配置。
            client: 复用的异步 HTTP 客户端。
        """
        self._config = config
        self._client = client

    async def stream(
        self,
        messages: Sequence[ChatMessage],
        filters: Optional[ProxyFilters] = None,
    ) -> AsyncIterator[dict[str, Any]]:
        """
        生成 OpenAI 格式的 SSE 数据块。

        Args:
            messages: 前端提供的对话历史。
            filters: 前端当前筛选条件。

        Yields:
            可直接序列化为 SSE ``data`` 的 OpenAI ChatCompletionChunk 字典。
        """
        if not self._config.llm_api_key:
            yield _error_chunk("未配置 LLM_API_KEY，无法调用大模型。")
            return

        conversation = self._build_messages(messages, filters)
        use_tools = True
        tool_rounds = 0
        produced_content = False

        while True:
            gathered = _empty_gathered()
            try:
                async for chunk in self._completion_stream(conversation, use_tools):
                    _accumulate_chunk(chunk, gathered)
                    yield chunk
            except ToolsUnsupportedError:
                if use_tools:
                    use_tools = False
                    continue
                yield _error_chunk("上游模型调用失败：不支持工具调用。")
                return
            except UpstreamError as error:
                yield _error_chunk(str(error))
                return
            except Exception as error:  # noqa: BLE001 - 保持流式错误可读
                yield _error_chunk(f"上游模型调用异常：{error}")
                return

            content = "".join(gathered["content"])
            produced_content = produced_content or bool(content.strip())

            tool_calls = _finalize_tool_calls(gathered["tool_calls"])
            if not tool_calls or not use_tools:
                break

            if tool_rounds >= self._config.llm_max_tool_rounds:
                break

            tool_rounds += 1
            conversation.append(
                {
                    "role": "assistant",
                    "content": content or None,
                    "tool_calls": tool_calls,
                }
            )
            for call in tool_calls:
                result = await execute_tool(
                    call["function"]["name"],
                    _merge_ui_filters(call["function"]["arguments"], filters),
                )
                conversation.append(
                    {
                        "role": "tool",
                        "tool_call_id": call["id"],
                        "content": result,
                    }
                )

        if not produced_content:
            yield _content_chunk(
                "抱歉，本次没有生成有效回答。可以换个问法，或让我查询某个国家 / 协议的节点情况。",
                self._config.llm_model,
            )

    def _build_messages(
        self,
        messages: Sequence[ChatMessage],
        filters: Optional[ProxyFilters],
    ) -> list[dict[str, Any]]:
        """构造发送给大模型的完整消息列表。"""
        system_prompt = _SYSTEM_PROMPT
        filter_text = _format_filters(filters)
        if filter_text:
            system_prompt += f"\n\n当前数据大屏筛选条件：\n{filter_text}"

        conversation: list[dict[str, Any]] = [
            {"role": "system", "content": system_prompt}
        ]
        for message in messages:
            conversation.append(
                {
                    "role": message.role,
                    "content": message.content,
                }
            )
        return conversation

    async def _completion_stream(
        self,
        messages: list[dict[str, Any]],
        use_tools: bool,
    ) -> AsyncIterator[dict[str, Any]]:
        """请求上游模型并逐块产出响应。"""
        url = _completion_url(self._config.llm_base_url)
        payload: dict[str, Any] = {
            "model": self._config.llm_model,
            "messages": messages,
            "stream": True,
            "temperature": 0.3,
        }
        if use_tools:
            payload["tools"] = TOOL_DEFINITIONS
            payload["tool_choice"] = "auto"

        headers = {
            "Authorization": f"Bearer {self._config.llm_api_key}",
            "Content-Type": "application/json",
        }

        try:
            async with self._client.stream(
                "POST",
                url,
                headers=headers,
                json=payload,
            ) as response:
                if response.status_code >= 400:
                    body = (await response.aread()).decode("utf-8", errors="replace")
                    if use_tools and response.status_code in {400, 422}:
                        raise ToolsUnsupportedError(body[:500])
                    raise UpstreamError(
                        f"上游模型返回 {response.status_code}：{body[:300]}"
                    )

                async for raw_line in response.aiter_lines():
                    line = raw_line.strip()
                    if not line:
                        continue
                    if line.startswith("data:"):
                        data = line[len("data:"):].strip()
                    elif line.startswith("{"):
                        data = line
                    else:
                        continue

                    if data == "[DONE]":
                        break
                    try:
                        chunk = json.loads(data)
                    except json.JSONDecodeError:
                        continue
                    if not isinstance(chunk, dict):
                        continue
                    if "error" in chunk:
                        raise UpstreamError(_extract_error(chunk["error"]))
                    yield chunk
        except httpx.HTTPError as error:
            raise UpstreamError(f"无法连接上游模型：{error}") from error


def _completion_url(base_url: str) -> str:
    """根据基础地址推导 chat completions 接口地址。"""
    normalized = base_url.strip().rstrip("/")
    if not normalized:
        return "https://api.deepseek.com/chat/completions"
    if normalized.endswith("/chat/completions"):
        return normalized
    return f"{normalized}/chat/completions"


def _format_filters(filters: Optional[ProxyFilters]) -> str:
    """把筛选条件格式化为提示词中的文本。"""
    if filters is None:
        return ""

    parts: list[str] = []
    if filters.schemes:
        parts.append(f"- 协议：{', '.join(filters.schemes)}")
    if filters.anonymity_levels:
        parts.append(f"- 匿名级别：{', '.join(filters.anonymity_levels)}")
    if filters.country_codes:
        parts.append(f"- 国家/地区代码：{', '.join(filters.country_codes)}")
    if filters.min_response_time_ms is not None or filters.max_response_time_ms is not None:
        lower = (
            "不限"
            if filters.min_response_time_ms is None
            else f"{filters.min_response_time_ms:g}ms"
        )
        upper = (
            "不限"
            if filters.max_response_time_ms is None
            else f"{filters.max_response_time_ms:g}ms"
        )
        parts.append(f"- 响应时间：{lower} ~ {upper}")
    return "\n".join(parts) if parts else "- 无（查看全部可用代理）"


def _merge_ui_filters(arguments_json: str, filters: Optional[ProxyFilters]) -> str:
    """把前端筛选条件作为工具参数的默认值。"""
    if filters is None:
        return arguments_json

    try:
        arguments = json.loads(arguments_json) if arguments_json else {}
    except json.JSONDecodeError:
        return arguments_json
    if not isinstance(arguments, dict):
        return arguments_json

    if filters.schemes and not arguments.get("schemes"):
        arguments["schemes"] = filters.schemes
    if filters.anonymity_levels and not arguments.get("anonymity_levels"):
        arguments["anonymity_levels"] = filters.anonymity_levels
    if filters.country_codes and not arguments.get("country_codes"):
        arguments["country_codes"] = filters.country_codes
    if (
        filters.min_response_time_ms is not None
        and arguments.get("min_response_time_ms") is None
    ):
        arguments["min_response_time_ms"] = filters.min_response_time_ms
    if (
        filters.max_response_time_ms is not None
        and arguments.get("max_response_time_ms") is None
    ):
        arguments["max_response_time_ms"] = filters.max_response_time_ms

    return json.dumps(arguments, ensure_ascii=False)


def _empty_gathered() -> dict[str, Any]:
    """创建一轮响应的累积状态。"""
    return {"content": [], "tool_calls": {}, "finish_reason": None}


def _accumulate_chunk(chunk: dict[str, Any], gathered: dict[str, Any]) -> None:
    """把流式响应块累积到本轮状态中。"""
    choices = chunk.get("choices")
    if not isinstance(choices, list) or not choices:
        return

    choice = choices[0]
    if not isinstance(choice, dict):
        return

    delta = choice.get("delta") or {}
    if isinstance(delta, dict):
        content = delta.get("content")
        if isinstance(content, str) and content:
            gathered["content"].append(content)

        for call in delta.get("tool_calls") or []:
            if not isinstance(call, dict):
                continue
            index = int(call.get("index", 0))
            entry = gathered["tool_calls"].setdefault(
                index,
                {
                    "id": "",
                    "type": "function",
                    "function": {"name": "", "arguments": ""},
                },
            )
            if call.get("id"):
                entry["id"] = str(call["id"])
            function = call.get("function") or {}
            if not isinstance(function, dict):
                continue
            if function.get("name"):
                entry["function"]["name"] += str(function["name"])
            if function.get("arguments"):
                entry["function"]["arguments"] += str(function["arguments"])

    if choice.get("finish_reason"):
        gathered["finish_reason"] = choice["finish_reason"]


def _finalize_tool_calls(
    accumulated: dict[int, dict[str, Any]],
) -> list[dict[str, Any]]:
    """把累积的工具调用整理成可回传给模型的结构。"""
    result: list[dict[str, Any]] = []
    for index in sorted(accumulated):
        call = accumulated[index]
        name = call["function"]["name"]
        if not name:
            continue
        result.append(
            {
                "id": call["id"] or f"call_{index}",
                "type": "function",
                "function": {
                    "name": name,
                    "arguments": call["function"]["arguments"] or "{}",
                },
            }
        )
    return result


def _content_chunk(text: str, model: str) -> dict[str, Any]:
    """构造一个包含文本增量的本地 OpenAI 响应块。"""
    return {
        "id": f"chatcmpl-local-{int(time.time() * 1000)}",
        "object": "chat.completion.chunk",
        "created": int(time.time()),
        "model": model,
        "choices": [
            {
                "index": 0,
                "delta": {"content": text},
                "finish_reason": None,
            }
        ],
    }


def _error_chunk(message: str) -> dict[str, Any]:
    """构造一个本地错误块。"""
    return {
        "error": {
            "message": message,
            "type": "upstream_error",
        }
    }


def _extract_error(error: Any) -> str:
    """从上游错误对象中提取可读信息。"""
    if isinstance(error, dict):
        message = error.get("message") or error.get("detail")
        if message:
            return str(message)
        return json.dumps(error, ensure_ascii=False)[:300]
    return str(error)
