"""The controlled-failure trigger, offline (SEEDED). Written BEFORE the recovery (2026-12-20).

It pins the behavior BEFORE the recovery: the computed numbers reach the user unchanged, and only
the independent check flags them. When the recovery lands, this test must change on purpose.
"""

from __future__ import annotations

from evals import controlled_failure as cf


def test_offline_trigger_reaches_user_and_check_catches_it():
    r = cf.run_offline()
    assert r["label"].startswith("SEEDED")
    assert r["shown_to_user"] == cf.SEEDED_ANSWER          # nothing stops or marks it today
    assert r["unmatched_numbers"] == ["117.49", "0.13"]    # the computed numbers, and only those
    assert [t["name"] for t in r["tools"]] == ["get_quote_history"]
    assert not r["tools"][0]["is_error"]
