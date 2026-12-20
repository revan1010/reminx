"""Terminal chat with the Reminx agent.

    cd agent && uv run python -m reminx_agent.cli
    cd agent && uv run python -m reminx_agent.cli --ask "First question" --ask "Follow-up"

Commands in the chat: /new (start again), /quit.
Each answer ends with one line: model passes, tool calls, tokens, cost, time.

With TELEGRAM_CHAT_ID set, the agent can propose price alerts. After the answer, this code shows
each proposal and its SHA-256, and the person types approve, refuse or defer (the human gate,
docs/final-project/gate-contract.md). The model never creates an alert itself.
"""

from __future__ import annotations

import argparse
import sys
from datetime import datetime, timezone
from typing import Callable

import anthropic

from . import config
from .alerts import DECISIONS, AlertContext, AlertStore, GateError, Proposal, render
from .fallback import claude_error_reason, plain_answer
from .loop import Agent, Answer, Usage
from .tools import ReminxClient

MAX_QUESTIONS = 20


def stats_line(ans: Answer, model: str) -> str:
    u = ans.usage
    tools = ", ".join(c.name + (" (error)" if c.is_error else "") for c in ans.tool_calls) or "none"
    return (f"[{model} | passes {ans.passes} | tools: {tools} | tokens in {u.input} + cache write "
            f"{u.cache_write} + cache read {u.cache_read}, out {u.output} | ${u.cost_usd(model):.4f} | "
            f"{ans.seconds:.1f} s | check: {ans.grounding.status}]")


def ask_once(agent: Agent, question: str) -> Answer | None:
    """Ask the agent. On a Claude API error, print a short reason and the plain fallback answer."""
    before = len(agent.messages)
    try:
        return agent.ask(question)
    except anthropic.APIError as e:
        reason = claude_error_reason(e)
        if reason is None:
            # Our request is wrong: a fallback answer would hide a bug.
            print(f"The Claude API refused the request: {e.message}")
            del agent.messages[before:]
            return None
    # Remove the failed question from the history; earlier questions stay.
    del agent.messages[before:]
    print(f"[{reason}]")
    print(plain_answer(agent.reminx, question, agent.last_compare))
    return None


def gate(proposals: list[Proposal], store: AlertStore, read: Callable[[str], str] = input,
         now: Callable[[], datetime] = lambda: datetime.now(timezone.utc)) -> list[str]:
    """Show each proposal and record the person's decision. End of input counts as defer."""
    done = []
    for p in proposals:
        print(render(p))
        shown = p.sha256  # the hash of what was just printed
        while True:
            try:
                answer = read("Decision (approve / refuse / defer): ").strip().lower()
            except (EOFError, KeyboardInterrupt):
                print()
                answer = "defer"
            if answer in DECISIONS:
                break
            print("Type approve, refuse or defer.")
        try:
            store.decide(p, shown, answer, now=now())
        except GateError as e:
            print(e)
            done.append("rejected")
            continue
        print({"approve": f"Alert saved ({shown[:16]}).",
               "refuse": "Refused. Nothing was saved.",
               "defer": "Deferred. Nothing was saved. Ask again later for a new proposal with fresh data."}[answer])
        done.append(answer)
    return done


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Reminx agent (read-only).")
    parser.add_argument("--ask", action="append", help="Ask this question (repeat for a follow-up), then exit.")
    parser.add_argument("--model", help="Claude model id. Default: REMINX_AGENT_MODEL or claude-haiku-5-5.")
    parser.add_argument("--effort", default="medium", choices=["low", "medium", "high"])
    args = parser.parse_args(argv)

    cfg = config.load()
    model = args.model or cfg.model
    reminx = ReminxClient(cfg.api_url, cfg.http_timeout_s)
    alerts = AlertContext(chat_id=cfg.telegram_chat_id) if cfg.telegram_chat_id else None
    store = AlertStore(cfg.state_dir)
    agent = Agent(anthropic.Anthropic(), reminx, model, effort=args.effort, alerts=alerts)
    total = Usage()
    asked = 0

    def handle(question: str) -> None:
        nonlocal asked
        ans = ask_once(agent, question)
        asked += 1
        if ans is None:
            agent.proposals.clear()  # a failed question shows no proposal
            return
        for f in ("input", "output", "cache_write", "cache_read"):
            setattr(total, f, getattr(total, f) + getattr(ans.usage, f))
        print(ans.text)
        print(stats_line(ans, model))
        if agent.proposals:
            if "approve" in gate(agent.proposals, store):
                print("Check alerts with: uv run python -m reminx_agent.alerts check")
            agent.proposals.clear()

    if args.ask:
        for q in args.ask:
            print(f"\n> {q}")
            handle(q)
        print(f"\nTotal: {asked} questions, ${total.cost_usd(model):.4f}")
        return 0

    mode = "price alerts on (human gate)" if alerts else "read-only"
    print(f"Reminx agent ({model}). {mode}. /new starts again, /quit ends.")
    while True:
        try:
            q = input("\n> ").strip()
        except (EOFError, KeyboardInterrupt):
            print()
            break
        if not q:
            continue
        if q == "/quit":
            break
        if q == "/new":
            agent.messages.clear()
            asked = 0
            print("New conversation.")
            continue
        if asked >= MAX_QUESTIONS:
            print(f"This conversation has {MAX_QUESTIONS} questions. Type /new to start again.")
            continue
        handle(q)
    print(f"Total: ${total.cost_usd(model):.4f}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
