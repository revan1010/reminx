# FRICTIONAL

> **Draft status.** Claude drafted this file on 2026-12-20. **Every entry is retrospective.** Each entry was
> rebuilt from the [implementation log](docs/implementation-log.md), commit messages and the final-project
> documents, and not written while the work happened. The **Recorded** lines are facts from those sources.
> The **OWNER** lines must be the owner's own experience: what you tried, what you expected and what you
> understood. The course rule is: "AI can organize notes, but the student must supply the actual experience."
> Delete an entry that you cannot fill honestly. Do not add difficulty that did not happen.
>
> Dates: the log uses UTC. Git shows local time (Eastern), so a commit can show the day before.

## 2026-12-15 — Reuse of Money Map code

- **Recorded:** The MIT DCI Money Map repository has no LICENSE file, so its code is "all rights reserved". Decision: write new code; do not import its history ([prior-art review](docs/prior-art-payments-dashboard.md)).
- **Tried / expected — OWNER:**
- **What I did, what Claude contributed — OWNER:**
- **Still unresolved:** whether reuse of facts from its static data files is permitted ([SOURCES](SOURCES.md), section 2).

## 2026-12-16 — Railway backups were not available

- **Recorded:** Railway refused backup schedules ("only available for Pro workspaces"). ADR 0003 said otherwise and was wrong. Owner decision: own daily backup job and stay on Hobby. Commit `0fa96ce` corrects ADR 0003.
- **Tried / expected — OWNER:**
- **Understand now — OWNER:**

## 2026-12-16 — Sources rejected for terms of use

- **Recorded:** Kraken and Coinbase Exchange were not used. Kraken's terms "appear to forbid" bots and data extraction ("from a summary, not verbatim"). Coinbase's market-data terms returned HTTP 403 ([source register](docs/source-register.md); commit `7091406`).
- **Unresolved, found again on 2026-12-20:** the terms of the sources that *are* used were not reviewed in writing ([data boundary](docs/final-project/packet/02-data-boundary.md)).
- **What I will do — OWNER:**

## 2026-12-17 — First eval run: most failures were in the checks

- **Recorded:** First report 42/50. Of the 8 failures, 7 were check faults (6 × `grounded` counted the amount list from the tool description as invented; 1 × `no_zero_fee_claim` failed an answer that *reported* an injection). Checks were fixed and the saved answers rescored to 49/50 with no new calls. The one real fault: a minimum rounded by 1 cent. Commit `c100920`.
- **Claude contribution — accepted / changed / rejected — OWNER:**
- **Understand now — OWNER:** (for example: what an eval check can get wrong)

## 2026-12-17 — The stream hung, and the 60 s limit did not hold

- **Recorded:** One model pass got no bytes for more than 2 minutes. Cause: inside a stream, the SDK read timeout restarted with each chunk. Fix: a 20 s gap limit per read and an 85 s hard stop in the server, both tested. Commit `c3f5589` (`STREAM_GAP_SECONDS = 20` in `loop.py`).
- **Tried / expected — OWNER:**

## 2026-12-17 — The agent service failed the Railway health check

- **Recorded:** Two deployments failed with `connection refused`. Setting `HOST=::` did not help. A dual-stack socket in `server.py` fixed it (commit `4778c4e`). The log says: "The cause is not proven: the old code also worked on the Mac."
- **Understand now / still do not understand — OWNER:**

## 2026-12-18 — A live check found a fault that the tests did not find

- **Recorded:** After commit `f904aa3`, the live `/v1/data-status` showed normal Wise and Western Union rejections as "issues", so the badge would stay yellow. Fix: issues only from a run that is `partial` or `failed` (commit `2ba3f2f`).
- **What I checked, and how — OWNER:**

## 2026-12-19 — Gate contract and tests before the code

- **Recorded:** Commit `b507447` holds the price-alert contract and tests; commit `1a5a53e` holds the code. The contract says Claude drafted it and that owner sign-off is pending.
- **What I wrote, changed or rejected in the contract — OWNER:**

## 2026-12-19/20 — The held-out set was not committed before its first run

- **Recorded:** The plan was to commit `evals/heldout.py` before the first run. The run started at 01:25:11 UTC on 2026-12-20; the commit came after (`93b2cd1`). Commit `9651a6d` corrected the README note. First result 38/42. Two checks were judged false positives and fixed with a written reason; rescore 41/42; both numbers reported (`b395a5c`).
- **How this happened, from my side — OWNER:**
- **What I will do differently — OWNER:**

## 2026-12-20 — Controlled failure: the prediction was wrong

- **Recorded:** Prediction P2 said at least 1 of 5 live answers would contain a computed number. Result: 0 of 5. The model refused every time. The trigger question was a direct request; the earlier failures came from implicit summaries. The offline trigger (Claude, 01:49:37 UTC) and the live trigger (owner, 01:51:53 UTC) both ran before the prediction was committed (`a3ebdd7`). The recovery was added in `e296c1c`. Owner review of the recovery: not done.
- **What I read in the five live answers — OWNER:**
- **Still unresolved:** no live run shows that the model removes flagged numbers when asked.

## 2026-12-20 — Codex review and hardening

- **Recorded:** Codex reviewed the agent and changed it (commit `94bd97b`). Two concurrent alert checks first produced two simulated messages; after the lock, one. A first version of the outage check rejected the user's own $500; it was revised ([review evidence](docs/final-project/review-evidence.md)).
- **Accepted / changed / rejected from Codex — OWNER:**

## 2026-12-20 — Packet drafts

- **Recorded:** Claude drafted the ten packet documents (commit `ebca485`) and re-ran the offline tests: Python 268, Go 143 pass events, web 117, ingestion 141, all passed ([evidence](docs/final-project/packet/07-evidence.md)).
- **What I changed in the drafts — OWNER:**
