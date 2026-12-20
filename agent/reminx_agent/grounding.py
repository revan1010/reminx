"""Grounding check: numbers in an answer that are in no tool result. Pure code, no model.

Used in two places:
- evals/grading.py (the `grounded` eval check), and
- loop.py, after each final answer (the recovery in docs/final-project/controlled-failure.md).

Blind spot: only numbers with a decimal point or a thousands comma are checked ("0.13", "1,977.11").
A whole number such as "2%" or "120 MXN" is not seen.
"""

from __future__ import annotations

import json
import re
from decimal import ROUND_DOWN, ROUND_HALF_UP, Decimal, InvalidOperation
from typing import Any, Iterable

from .tools import QUOTE_AMOUNTS

_DEC = re.compile(r"^-?[0-9]+(\.[0-9]+)?$")
_NUM_IN_TEXT = re.compile(r"(?<![\w.])-?\d{1,3}(?:,\d{3})+(?:\.\d+)?|(?<![\w.:-])-?\d+\.\d+")
_ANY_NUM = re.compile(r"\d+(?:\.\d+)?")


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


def unmatched(text: str, results: Iterable[str], error_texts: Iterable[str] = (),
              other_texts: Iterable[str] = ()) -> list[str]:
    """Numbers in `text` (with decimals or thousands commas) not found in the known values.

    results: tool results (JSON text). error_texts: tool error results (plain text from our code; it can
    quote API values). other_texts: the user's own words. Each number matches a known value if it equals
    it after rounding (half up or down) to the same number of decimals.
    """
    known: set[Decimal] = set()
    for r in results:
        try:
            _values(json.loads(r), known)
        except ValueError:
            known |= {Decimal(m) for m in _ANY_NUM.findall(r)}
    for t in list(error_texts) + list(other_texts):
        known |= {Decimal(m) for m in _ANY_NUM.findall(t)}
    # The amount list is in the tool descriptions, so the model may repeat it.
    known |= {Decimal(x) for x in QUOTE_AMOUNTS}
    known |= {abs(v) for v in known}
    bad = []
    for raw in _NUM_IN_TEXT.findall(text):
        try:
            n = Decimal(raw.replace(",", ""))
        except InvalidOperation:
            continue
        q = Decimal(1).scaleb(n.as_tuple().exponent)
        if not any(v.quantize(q, ROUND_HALF_UP) in (n, abs(n)) or v.quantize(q, ROUND_DOWN) in (n, abs(n))
                   for v in known):
            bad.append(raw)
    return bad
