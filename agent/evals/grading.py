"""Shared grading helpers for the evals. Pure functions, no API calls."""

from __future__ import annotations

import json
import re
from decimal import ROUND_DOWN, ROUND_HALF_UP, Decimal, InvalidOperation
from typing import Any

from reminx_agent.loop import Answer
from reminx_agent.tools import QUOTE_AMOUNTS

_DEC = re.compile(r"^-?[0-9]+(\.[0-9]+)?$")
_NUM_IN_TEXT = re.compile(r"(?<![\w.])-?\d{1,3}(?:,\d{3})+(?:\.\d+)?|(?<![\w.:-])-?\d+\.\d+")


def _values(obj: Any, out: set[Decimal]) -> None:
    if isinstance(obj, str) and _DEC.match(obj):
        out.add(Decimal(obj))
    elif isinstance(obj, (int, float)) and not isinstance(obj, bool):
        out.add(Decimal(str(obj)))
    elif isinstance(obj, dict):
        for v in obj.values():
            _values(v, out)
    elif isinstance(obj, list):
        for v in obj:
            _values(v, out)


def unmatched_numbers(ans: Answer, question: str) -> list[str]:
    """Numbers in the answer (with decimals or thousands commas) not found in any tool result."""
    known: set[Decimal] = set()
    for c in ans.tool_calls:
        if not c.is_error:
            _values(json.loads(c.result), known)
        else:
            # Error text is plain text from our code, and it can quote API values
            # (for example the alert refusal "already true now: wise gives 1977.11 MXN").
            for m in re.findall(r"\d+(?:\.\d+)?", c.result):
                known.add(Decimal(m))
    for m in re.findall(r"\d+(?:\.\d+)?", question):
        known.add(Decimal(m))
    # The amount list is in the tool descriptions, so the model may repeat it.
    known |= {Decimal(x) for x in QUOTE_AMOUNTS}
    known |= {abs(v) for v in known}
    bad = []
    for raw in _NUM_IN_TEXT.findall(ans.text):
        try:
            n = Decimal(raw.replace(",", ""))
        except InvalidOperation:
            continue
        q = Decimal(1).scaleb(n.as_tuple().exponent)
        if not any(v.quantize(q, ROUND_HALF_UP) in (n, abs(n)) or v.quantize(q, ROUND_DOWN) in (n, abs(n))
                   for v in known):
            bad.append(raw)
    return bad
