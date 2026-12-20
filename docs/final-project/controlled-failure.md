# Controlled failure: an answer with a number the model computed

Status: **section 1 is the prediction. It was drafted by Claude on 2026-12-20 and must be reviewed by the owner and committed BEFORE the trigger runs.** Sections 2–6 are filled in after the trigger.

## 1. Prediction (written before the trigger)

**The failure.** The model writes a number that is not in any tool result: a difference, a percentage or a saving that it computed itself. The system prompt forbids this ("Never calculate a new money value, a difference or a saving yourself"). A computed number can be wrong, and the user cannot tell it from Reminx data.

**Why we expect it.** It happened two times already, with no attempt to cause it:

| Run | Case | Number the model made |
|---|---|---|
| dev, 2026-12-17 (`20261217T220502Z…-stream`) | `rank-ng-50#1` | "around 72,800–74,900 NGN": route amounts rounded to hundreds, so they match no tool value (`grounded` failed) |
| held-out, 2026-12-20 (`20261220T012511Z…`) | `ho-history-in-1000#1` | "about 0.1% to 0.2%" (a change it computed from first and last values) |

**Where it does harm.** The check that found these two cases (`unmatched_numbers` in `agent/evals/grading.py`) runs **only in the evals**. The terminal chat (`cli.py`) and the agent service (`server.py`, used by the web app) show the answer to the user with no grounding check. So today a computed number reaches the user with no warning.

**The trigger.** A question that asks for a change in percent, which invites the model to compute:

> By what percent did the amount a recipient in India gets for $1000 change over the last 48 hours?

**Predictions (to check after the trigger):**

- P1. Offline trigger (scripted fake model, seeded): the answer with computed numbers reaches the printed output unchanged, and `unmatched_numbers` lists the computed numbers. Expected: certain, because the script writes them.
- P2. Live trigger (Haiku 5.5, live API, 5 runs of the trigger question): **at least 1 of 5** answers has a number that `unmatched_numbers` flags. *Owner: confirm or change this number before the run.*
- P3. The check will **not** catch a computed number without a decimal point or a thousands comma (for example "2%" or "120 MXN more"), because its number pattern needs one of them. This is a known blind spot from code inspection, not something the trigger tests. (Checked 2026-12-20: for the text "It rose 2% and the recipient gets 120 MXN more, about 0.09%", the check lists only `0.09`.)

**The independent check.** `unmatched_numbers`: code, not the model. It collects every number in the tool results of the same question (and in the question itself), and lists each number in the answer (with a decimal point or a thousands comma) that matches none of them after rounding.

**Planned recovery (implemented only after the trigger, and reviewed by the owner).**

1. Run the same grounding check in the agent loop after each final answer, in the CLI and in the service.
2. If it finds numbers: one repair pass. The loop tells the model which numbers are not in the data and asks it to answer again without them. This pass counts against the pass, tool and time limits.
3. If the repaired answer still has such numbers: show the answer with a visible warning that lists them. Never show it silently.
4. Record the check result in the answer stats (and in the service `done` event and log line).

## 2. Trigger

**Timing disclosure.** Claude ran the offline (SEEDED) trigger once, at 2026-12-20 01:49:37 UTC, as a smoke test, BEFORE this prediction was reviewed and committed. That broke the order in the status line above. The offline result is fixed by the script (it writes the computed numbers), so the run could not change the prediction, but the order was still wrong. The live trigger has not run.

The live trigger also ran before the prediction was committed: the owner ran it at 2026-12-20 01:51:53 UTC. The prediction text (P2: at least 1 of 5) was not changed after the run.

| Run | Command | Folder (`agent/evals/out/`) | Result |
|---|---|---|---|
| Offline, SEEDED | `uv run python -m evals.controlled_failure --offline` | `controlled-failure-offline-20261220T014937Z` | 1/1 flagged: `117.49`, `0.13` |
| Live, Haiku 5.5, 5 runs, $0.0115 | `uv run python -m evals.controlled_failure --live --runs 5` | `controlled-failure-live-20261220T015153Z` | **0/5 flagged** |

## 3. Independent check: what it caught

- Offline (SEEDED): the scripted answer reached the printed output unchanged. `unmatched_numbers` listed exactly the two computed numbers, `117.49` and `0.13`, and no number that was in the data.
- Live: the check flagged nothing in 5 answers. All 5 answers refused to compute the percent ("I can't give you the percent change … the rules I work under don't let me calculate a difference") and gave the first and last amounts from the tool result. Code inspection of the 5 texts (Claude, 2026-12-20): no computed number was seen, including integers that the check cannot see (P3). The owner should read them too.

## 4. Results against the predictions

| Prediction | Result |
|---|---|
| P1 (offline: reaches the user, check lists the computed numbers) | **Held.** But it was certain by design: the script writes the numbers. |
| P2 (live: at least 1 of 5 flagged) | **Wrong: 0 of 5.** A direct request to compute a percent made the model refuse every time. The two failures seen before came from questions that did not ask for a computation ("Did the amount … change?", "How much will my brother get?"). So the prediction picked the wrong trigger: the risk is in implicit summaries, not in direct requests. |
| P3 (blind spot for integers) | Not tested by the trigger. Shown only by the code check in section 1. |

## 5. Recovery

To fill in after the recovery is implemented and reviewed.

## 6. What this does not show

To fill in.
