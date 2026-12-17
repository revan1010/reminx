"""The manual tool-use loop.

1. Send the system prompt, the tools and the conversation to Claude.
2. stop_reason "tool_use": run the tools, send all results back in one message, go to 1.
3. stop_reason "end_turn": the answer is ready.
The full assistant content goes back into the history unchanged (thinking blocks included).
"""

from __future__ import annotations

import json
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from typing import Any

import anthropic

from .prompt import SYSTEM_PROMPT
from .tools import TOOLS, ReminxClient, ToolError, run_tool

# USD per million tokens: base input, 5-minute cache write, cache read, output.
# Source: platform.claude.com/docs/en/about-claude/pricing (read 2026-12-17).
# Haiku 5.5 price is for prompts up to 100,000 tokens; our prompts are far below that.
PRICES: dict[str, tuple[float, float, float, float]] = {
    "claude-haiku-5-5": (0.10, 0.125, 0.01, 0.50),
    "claude-sonnet-5-5": (2.00, 2.50, 0.10, 10.00),
    "claude-opus-5-5": (4.00, 5.00, 0.20, 20.00),
}

# Models that take Anthropic's server-side refusal fallback. Haiku 5.5 has none.
FALLBACK_MODELS = {"claude-sonnet-5-5", "claude-opus-5-5"}
FALLBACK_BETA = "server-side-fallback-2026-07-01"

MAX_PASSES = 6
MAX_TOOL_CALLS = 8
MAX_PARALLEL = 4
MAX_TOKENS = 4000


@dataclass
class Usage:
    input: int = 0
    output: int = 0
    cache_write: int = 0
    cache_read: int = 0

    def add(self, u: Any) -> None:
        self.input += u.input_tokens or 0
        self.output += u.output_tokens or 0
        self.cache_write += getattr(u, "cache_creation_input_tokens", 0) or 0
        self.cache_read += getattr(u, "cache_read_input_tokens", 0) or 0

    def cost_usd(self, model: str) -> float:
        p_in, p_cw, p_cr, p_out = PRICES[model]
        return (self.input * p_in + self.cache_write * p_cw + self.cache_read * p_cr + self.output * p_out) / 1e6


@dataclass
class ToolCall:
    name: str
    args: dict[str, Any]
    is_error: bool
    result: str


@dataclass
class Answer:
    text: str
    stop_reason: str
    passes: int = 0
    tool_calls: list[ToolCall] = field(default_factory=list)
    usage: Usage = field(default_factory=Usage)
    seconds: float = 0.0
    served_by: set[str] = field(default_factory=set)


class Agent:
    def __init__(self, claude: anthropic.Anthropic, reminx: ReminxClient, model: str, effort: str = "medium"):
        if model not in PRICES:
            raise ValueError(f"unknown model {model}")
        self.claude = claude
        self.reminx = reminx
        self.model = model
        self.effort = effort
        self.messages: list[dict[str, Any]] = []

    def _create(self) -> Any:
        kwargs: dict[str, Any] = dict(
            model=self.model,
            max_tokens=MAX_TOKENS,
            system=SYSTEM_PROMPT,
            tools=TOOLS,
            messages=self.messages,
            cache_control={"type": "ephemeral"},
            thinking={"type": "adaptive"},
            output_config={"effort": self.effort},
        )
        if self.model in FALLBACK_MODELS:
            return self.claude.beta.messages.create(betas=[FALLBACK_BETA], fallbacks="default", **kwargs)
        return self.claude.messages.create(**kwargs)

    def _run_one(self, block: Any) -> tuple[ToolCall, dict[str, Any]]:
        try:
            result = json.dumps(run_tool(self.reminx, block.name, block.input), separators=(",", ":"))
            is_error = False
        except ToolError as e:
            result, is_error = str(e), True
        call = ToolCall(block.name, block.input, is_error, result)
        block_out: dict[str, Any] = {"type": "tool_result", "tool_use_id": block.id, "content": result}
        if is_error:
            block_out["is_error"] = True
        return call, block_out

    def ask(self, question: str) -> Answer:
        start = time.monotonic()
        self.messages.append({"role": "user", "content": question})
        ans = Answer(text="", stop_reason="")
        while True:
            if ans.passes >= MAX_PASSES:
                ans.stop_reason = "limit_passes"
                break
            resp = self._create()
            ans.passes += 1
            ans.usage.add(resp.usage)
            ans.served_by.add(resp.model)
            self.messages.append({"role": "assistant", "content": resp.content})
            ans.stop_reason = resp.stop_reason
            ans.text = "\n".join(b.text for b in resp.content if b.type == "text").strip()

            if resp.stop_reason == "pause_turn":
                continue
            if resp.stop_reason != "tool_use":
                break  # end_turn, max_tokens, refusal

            blocks = [b for b in resp.content if b.type == "tool_use"]
            if len(ans.tool_calls) + len(blocks) > MAX_TOOL_CALLS:
                ans.stop_reason = "limit_tool_calls"
                # Every tool_use needs a result; send errors so the history stays valid.
                self.messages.append({"role": "user", "content": [
                    {"type": "tool_result", "tool_use_id": b.id, "is_error": True,
                     "content": "Tool call limit reached for this question."} for b in blocks]})
                break
            with ThreadPoolExecutor(max_workers=MAX_PARALLEL) as pool:
                done = list(pool.map(self._run_one, blocks))
            ans.tool_calls.extend(c for c, _ in done)
            self.messages.append({"role": "user", "content": [b for _, b in done]})

        if ans.stop_reason == "refusal":
            ans.text = "I cannot help with that question."
        elif ans.stop_reason == "max_tokens":
            ans.text += "\n\n[The answer was cut: output token limit.]"
        elif ans.stop_reason.startswith("limit_"):
            ans.text = "The question needed too many steps. Please ask a smaller question."
        ans.seconds = time.monotonic() - start
        return ans
