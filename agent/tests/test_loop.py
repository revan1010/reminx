"""Loop tests with a fake Claude client and a fake Go API (free, offline)."""

from __future__ import annotations

import json
from types import SimpleNamespace as NS
from typing import Any

from reminx_agent import loop
from reminx_agent.loop import Agent

from .fakes import FakeAPI, json_response


def usage(i=10, o=5, cw=0, cr=0):
    return NS(input_tokens=i, output_tokens=o, cache_creation_input_tokens=cw, cache_read_input_tokens=cr)


def text(t):
    return NS(type="text", text=t)


def tool_use(id, name, input):
    return NS(type="tool_use", id=id, name=name, input=input)


class FakeClaude:
    """Returns the scripted responses in order and records each request."""

    def __init__(self, responses: list[Any]):
        self._responses = list(responses)
        self.requests: list[dict[str, Any]] = []
        self.messages = NS(create=self._create)
        self.beta = NS(messages=NS(create=self._create))

    def _create(self, **kw):
        # Copy the list: the loop appends to it after the call.
        self.requests.append({**kw, "messages": list(kw["messages"])})
        return self._responses.pop(0)


def resp(content, stop, model="claude-haiku-5-5", u=None):
    return NS(content=content, stop_reason=stop, model=model, usage=u or usage())


STATUS = {"checked_at": "t", "stale_after_hours": 2, "data": []}
CORRIDORS = {"data": []}


def api():
    def handler(req):
        return json_response(STATUS if req.url.path == "/v1/data-status" else CORRIDORS)
    return FakeAPI(handler)


def test_two_tools_one_result_message_then_answer():
    claude = FakeClaude([
        resp([tool_use("a", "get_data_status", {}), tool_use("b", "list_supported_corridors", {})], "tool_use",
             u=usage(10, 5, 100, 0)),
        resp([text("Data is fresh.")], "end_turn", u=usage(20, 7, 0, 100)),
    ])
    agent = Agent(claude, api().client(), "claude-haiku-5-5")
    ans = agent.ask("Is the data fresh?")

    assert ans.text == "Data is fresh." and ans.stop_reason == "end_turn" and ans.passes == 2
    assert [c.name for c in ans.tool_calls] == ["get_data_status", "list_supported_corridors"]
    # Both results go back in ONE user message, in order, with matching ids.
    results = claude.requests[1]["messages"][-1]
    assert results["role"] == "user"
    assert [b["tool_use_id"] for b in results["content"]] == ["a", "b"]
    assert json.loads(results["content"][0]["content"])["stale_after_hours"] == 2
    # The assistant content goes back unchanged.
    first_content = claude.requests[1]["messages"][1]["content"]
    assert [b.type for b in first_content] == ["tool_use", "tool_use"]
    assert first_content[0].id == "a"
    # Usage adds up over the passes; cost uses the Haiku 5.5 prices.
    assert (ans.usage.input, ans.usage.output, ans.usage.cache_write, ans.usage.cache_read) == (30, 12, 100, 100)
    assert abs(ans.usage.cost_usd("claude-haiku-5-5") - (30 * 0.10 + 100 * 0.125 + 100 * 0.01 + 12 * 0.50) / 1e6) < 1e-12


def test_request_settings_for_haiku():
    claude = FakeClaude([resp([text("hi")], "end_turn")])
    Agent(claude, api().client(), "claude-haiku-5-5").ask("hi")
    r = claude.requests[0]
    assert r["model"] == "claude-haiku-5-5"
    assert r["thinking"] == {"type": "adaptive"} and r["output_config"] == {"effort": "medium"}
    assert r["cache_control"] == {"type": "ephemeral"}
    assert "fallbacks" not in r and "temperature" not in r


def test_sonnet_uses_server_side_fallback():
    claude = FakeClaude([resp([text("hi")], "end_turn", model="claude-sonnet-5-5")])
    Agent(claude, api().client(), "claude-sonnet-5-5").ask("hi")
    assert claude.requests[0]["fallbacks"] == "default"
    assert claude.requests[0]["betas"] == [loop.FALLBACK_BETA]


def test_tool_error_goes_back_with_is_error():
    claude = FakeClaude([
        resp([tool_use("a", "compare_routes", {"corridor": "Canada", "amount": "5"})], "tool_use"),
        resp([text("Reminx has no data for Canada.")], "end_turn"),
    ])
    fake = api()
    ans = Agent(claude, fake.client(), "claude-haiku-5-5").ask("Canada?")
    block = claude.requests[1]["messages"][-1]["content"][0]
    assert block["is_error"] is True and "corridor" in block["content"]
    assert ans.tool_calls[0].is_error and fake.requests == []


def test_pass_limit_stops_a_runaway_loop():
    claude = FakeClaude([resp([tool_use(f"t{i}", "get_data_status", {})], "tool_use")
                         for i in range(loop.MAX_PASSES)])
    ans = Agent(claude, api().client(), "claude-haiku-5-5").ask("loop")
    assert ans.stop_reason == "limit_passes" and ans.passes == loop.MAX_PASSES
    assert "too many steps" in ans.text


def test_refusal_and_max_tokens_messages():
    a = Agent(FakeClaude([resp([], "refusal")]), api().client(), "claude-haiku-5-5").ask("x")
    assert a.text == "I cannot help with that question."
    b = Agent(FakeClaude([resp([text("part")], "max_tokens")]), api().client(), "claude-haiku-5-5").ask("x")
    assert b.text.startswith("part") and "cut" in b.text


def test_history_keeps_earlier_questions():
    claude = FakeClaude([resp([text("one")], "end_turn"), resp([text("two")], "end_turn")])
    agent = Agent(claude, api().client(), "claude-haiku-5-5")
    agent.ask("first")
    agent.ask("second")
    roles = [m["role"] for m in claude.requests[1]["messages"]]
    assert roles == ["user", "assistant", "user"]
