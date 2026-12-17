"""Terminal chat with the Reminx agent.

    cd agent && uv run python -m reminx_agent.cli
    cd agent && uv run python -m reminx_agent.cli --ask "First question" --ask "Follow-up"

Commands in the chat: /new (start again), /quit.
Each answer ends with one line: model passes, tool calls, tokens, cost, time.
"""

from __future__ import annotations

import argparse
import sys

import anthropic

from . import config
from .fallback import plain_answer
from .loop import Agent, Answer, Usage
from .tools import ReminxClient

MAX_QUESTIONS = 20


def stats_line(ans: Answer, model: str) -> str:
    u = ans.usage
    tools = ", ".join(c.name + (" (error)" if c.is_error else "") for c in ans.tool_calls) or "none"
    return (f"[{model} | passes {ans.passes} | tools: {tools} | tokens in {u.input} + cache write "
            f"{u.cache_write} + cache read {u.cache_read}, out {u.output} | ${u.cost_usd(model):.4f} | "
            f"{ans.seconds:.1f} s]")


def ask_once(agent: Agent, question: str) -> Answer | None:
    """Ask the agent. On a Claude API error, print a short reason and the plain fallback answer."""
    before = len(agent.messages)
    try:
        return agent.ask(question)
    except anthropic.BadRequestError as e:
        # Our request is wrong: a fallback answer would hide a bug.
        print(f"The Claude API refused the request: {e.message}")
        del agent.messages[before:]
        return None
    except anthropic.AuthenticationError:
        reason = "the Claude API refused the key (check ANTHROPIC_API_KEY in agent/.env)"
    except anthropic.PermissionDeniedError:
        reason = "the key has no permission for this model"
    except anthropic.RateLimitError:
        reason = "the Claude API is busy (rate limit) after 2 retries"
    except anthropic.APIStatusError as e:
        reason = f"the Claude API had an error (HTTP {e.status_code}) after 2 retries"
    except anthropic.APITimeoutError:
        reason = "the Claude API did not answer in time"
    except anthropic.APIConnectionError:
        reason = "the Claude API is not reachable"
    # Remove the failed question from the history; earlier questions stay.
    del agent.messages[before:]
    print(f"[{reason}]")
    print(plain_answer(agent.reminx, question, agent.last_compare))
    return None


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Reminx agent (read-only).")
    parser.add_argument("--ask", action="append", help="Ask this question (repeat for a follow-up), then exit.")
    parser.add_argument("--model", help="Claude model id. Default: REMINX_AGENT_MODEL or claude-haiku-5-5.")
    parser.add_argument("--effort", default="medium", choices=["low", "medium", "high"])
    args = parser.parse_args(argv)

    cfg = config.load()
    model = args.model or cfg.model
    reminx = ReminxClient(cfg.api_url, cfg.http_timeout_s)
    agent = Agent(anthropic.Anthropic(), reminx, model, effort=args.effort)
    total = Usage()
    asked = 0

    def handle(question: str) -> None:
        nonlocal asked
        ans = ask_once(agent, question)
        asked += 1
        if ans is None:
            return
        for f in ("input", "output", "cache_write", "cache_read"):
            setattr(total, f, getattr(total, f) + getattr(ans.usage, f))
        print(ans.text)
        print(stats_line(ans, model))

    if args.ask:
        for q in args.ask:
            print(f"\n> {q}")
            handle(q)
        print(f"\nTotal: {asked} questions, ${total.cost_usd(model):.4f}")
        return 0

    print(f"Reminx agent ({model}). Read-only. /new starts again, /quit ends.")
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
