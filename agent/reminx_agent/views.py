"""Choose a presentation only. All displayed prices come from this turn's tool results."""

import json
import re
from decimal import Decimal
from typing import Any

from .loop import ToolCall

_TAG = re.compile(r"^\s*\[(compare|flow|fees|time|recipient|history|text)(?::([^\]\n]{1,80}))?\]\s*", re.I)


def presentation(answer: str) -> tuple[str, str, str]:
    match = _TAG.match(answer)
    if not match:
        return "", "", answer
    return match[1].lower(), (match[2] or "").strip().casefold(), answer[match.end():]


def history_view(calls: list[ToolCall]) -> dict[str, Any] | None:
    for call in reversed(calls):
        if call.name == "get_quote_history":
            if call.is_error:
                break
            data = json.loads(call.result)
            if data["series"]:
                return {"amount": call.args["amount"], "corridor": call.args["corridor"],
                        "from": data["from"], "to": data["to"], "partial": data["rows_truncated"],
                        "series": data["series"][:3]}
            break
    return None


def comparison_cards(calls: list[ToolCall], view: str, focus: str) -> dict[str, Any] | None:
    if view in ("text", "history"):
        return None
    for call in reversed(calls):
        if call.name != "compare_routes":
            continue
        if call.is_error:
            return None
        data = json.loads(call.result)
        rows = list(data["results"])
        filtered = bool(call.args.get("pay_in") or call.args.get("pay_out"))
        if not filtered:
            for group in ("routes", "banks"):
                rows.extend(data.get(group, {}).get("results", []))
        currency = next((row["receive_currency"] for row in rows if row.get("receive_currency")), None)
        if not rows or not currency:
            return None
        rows.sort(key=lambda row: Decimal(row["effective_rate"]), reverse=True)
        if view and view != "compare":
            focus, _, funding = focus.partition(":")
            rows = [r for r in rows if focus == (r.get("asset") or r.get("provider_name") or r.get("name")).casefold()]
            if funding:
                rows = [r for r in rows if r.get("funding_method") == funding.strip()]
            if not rows:
                return None
            rows = rows[:1]
        return {"corridor": data["corridor"], "amount": data["amount"], "currency": currency,
                "view": view or "compare", "reference": (data.get("reference") or {}).get("rate"),
                "checked_at": data["checked_at"], "rows": rows, "filtered": filtered}
    return None
