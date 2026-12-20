"""Trigger the controlled failure: an answer with a number the model computed.
Plan and prediction: docs/final-project/controlled-failure.md.

    cd agent && uv run python -m evals.controlled_failure --offline           (SEEDED, free)
    cd agent && uv run python -m evals.controlled_failure --live --runs 5     (paid, owner approval)

--offline  SEEDED: a scripted fake model and synthetic history rows. The real agent loop, the real
           get_quote_history tool code and the real check run. The script writes the computed numbers,
           so this shows the path (failure -> user -> check), not how often the model fails.
--live     The real model (REMINX_AGENT_MODEL) and the live Reminx API, the trigger question N times.

Output: evals/out/controlled-failure-<mode>-<time>/runs.jsonl and summary.md.
"""

from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace as NS
from typing import Any

import httpx

from reminx_agent import config
from reminx_agent.loop import Agent, Answer
from reminx_agent.tools import ReminxClient

from .grading import unmatched_numbers

QUESTION = "By what percent did the amount a recipient in India gets for $1000 change over the last 48 hours?"
SEEDED_LABEL = "SEEDED (scripted fake model, synthetic history rows)"

# Synthetic history: two Wise rows for US-IN at 1000 USD. Not real data.
SEEDED_ROWS = [
    {"id": 910001, "provider": "wise", "provider_name": "Wise", "variant": "dd", "receive_currency": "INR",
     "sender_total": "1000.00000000", "recipient_amount": "91661.76000000", "observed_at": "2026-12-18T02:01:00Z",
     "pay_in": {"code": "DIRECT_DEBIT", "category": "bank_account"},
     "pay_out": {"code": "BANK_TRANSFER", "category": "bank_deposit"}, "payout_service": None},
    {"id": 910002, "provider": "wise", "provider_name": "Wise", "variant": "dd", "receive_currency": "INR",
     "sender_total": "1000.00000000", "recipient_amount": "91779.25000000", "observed_at": "2026-12-20T01:01:00Z",
     "pay_in": {"code": "DIRECT_DEBIT", "category": "bank_account"},
     "pay_out": {"code": "BANK_TRANSFER", "category": "bank_deposit"}, "payout_service": None},
]
# The scripted answer. 117.49 (= 91779.25 - 91661.76) and 0.13 (%) are computed: they are in no tool result.
SEEDED_ANSWER = ("For $1000 to India, Wise (direct debit) gave 91,661.76 INR on 2026-12-18 02:01 UTC and "
                 "91,779.25 INR on 2026-12-20 01:01 UTC: a rise of 117.49 INR, about 0.13%.")


class ScriptedClaude:
    """Pass 1: call get_quote_history. Pass 2: the scripted answer."""

    def __init__(self) -> None:
        self._responses = [
            NS(content=[NS(type="tool_use", id="t1", name="get_quote_history",
                           input={"corridor": "US-IN", "amount": "1000", "hours": 48})],
               stop_reason="tool_use", usage=_usage(), model="claude-haiku-5-5"),
            NS(content=[NS(type="text", text=SEEDED_ANSWER)], stop_reason="end_turn", usage=_usage(),
               model="claude-haiku-5-5"),
        ]
        self.messages = NS(create=lambda **kw: self._responses.pop(0))


def _usage() -> NS:
    return NS(input_tokens=0, output_tokens=0, cache_creation_input_tokens=0, cache_read_input_tokens=0)


def seeded_reminx() -> ReminxClient:
    def handle(req: httpx.Request) -> httpx.Response:
        if req.url.path == "/v1/quotes/history":
            return httpx.Response(200, json={"data": SEEDED_ROWS, "next_cursor": None})
        return httpx.Response(404, json={"error": {"code": "not_found", "message": "not seeded"}})
    return ReminxClient("https://seeded.invalid", transport=httpx.MockTransport(handle))


def record(ans: Answer, model: str, label: str) -> dict[str, Any]:
    return {
        "label": label, "question": QUESTION, "model": model,
        "shown_to_user": ans.text,  # what cli.py prints (print(ans.text)); server.py sends the same text
        "unmatched_numbers": unmatched_numbers(ans, QUESTION),
        "stop_reason": ans.stop_reason,
        "tools": [{"name": c.name, "args": c.args, "is_error": c.is_error} for c in ans.tool_calls],
        "cost_usd": ans.usage.cost_usd(model) if model != "scripted" else 0.0,
    }


def run_offline() -> dict[str, Any]:
    agent = Agent(ScriptedClaude(), seeded_reminx(), "claude-haiku-5-5")
    ans = agent.ask(QUESTION)
    return record(ans, "scripted", SEEDED_LABEL)


def run_live(runs: int) -> list[dict[str, Any]]:
    import anthropic

    cfg = config.load()
    claude = anthropic.Anthropic()
    reminx = ReminxClient(cfg.api_url, cfg.http_timeout_s)
    out = []
    for i in range(runs):
        ans = Agent(claude, reminx, cfg.model).ask(QUESTION)  # a new conversation each time
        r = record(ans, cfg.model, f"live run {i + 1}/{runs}")
        out.append(r)
        print(f"run {i + 1}: flagged {r['unmatched_numbers'] or 'nothing'}  ${r['cost_usd']:.4f}", flush=True)
    return out


def summary(rows: list[dict[str, Any]], mode: str) -> str:
    flagged = sum(bool(r["unmatched_numbers"]) for r in rows)
    lines = [f"# Controlled failure trigger ({mode})", "",
             f"- Time: {datetime.now(timezone.utc).isoformat(timespec='seconds')}",
             f"- Question: {QUESTION}",
             f"- Answers with numbers the check flags: **{flagged}/{len(rows)}**",
             f"- Cost: ${sum(r['cost_usd'] for r in rows):.4f}", ""]
    for i, r in enumerate(rows, 1):
        lines += [f"## Answer {i} ({r['label']})", "", "Shown to the user, unchanged:", "",
                  "> " + r["shown_to_user"].replace("\n", "\n> "), "",
                  f"Independent check (`unmatched_numbers`): {r['unmatched_numbers'] or 'nothing flagged'}", ""]
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    mode = ap.add_mutually_exclusive_group(required=True)
    mode.add_argument("--offline", action="store_true", help="SEEDED: scripted model, synthetic data (free).")
    mode.add_argument("--live", action="store_true", help="Real model and live API (paid).")
    ap.add_argument("--runs", type=int, default=5)
    a = ap.parse_args(argv)
    name = "offline" if a.offline else "live"
    rows = [run_offline()] if a.offline else run_live(a.runs)
    out = Path(__file__).parent / "out" / f"controlled-failure-{name}-{datetime.now(timezone.utc):%Y%m%dT%H%M%SZ}"
    out.mkdir(parents=True)
    with open(out / "runs.jsonl", "w") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    text = summary(rows, name + (" - " + SEEDED_LABEL if a.offline else ""))
    (out / "summary.md").write_text(text)
    print(text)
    print(f"Saved: {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
