# Reminx agent (M5)

A Python agent that answers remittance questions with Reminx data. It is read-only, except for price alerts that a person approves at a gate (CLI only, see below). Plan: [`docs/m5-plan.md`](../docs/m5-plan.md).

Status: **phase 1 done** (steps 5a–5c: tools, manual loop, limits, plain fallback answer, terminal chat, evals). First eval run: 49/50 (98 %) on Haiku 5.5. **Phase 2 done** (2026-12-17): the agent service `server.py` runs on Railway (service `agent`, private network only), behind the Go endpoint `POST /v1/agent/chat`.

## Setup

Needs [`uv`](https://docs.astral.sh/uv/) (`brew install uv`). `uv` gets Python 3.12 for this folder only.

```bash
cd agent && uv sync
```

## Chat (paid: each question calls the Claude API)

```bash
cd agent && uv run python -m reminx_agent.cli
```

```bash
cd agent && uv run python -m reminx_agent.cli --ask "Cheapest way to send $200 to the Philippines?" --ask "And for cash pickup?"
```

In the chat: `/new` starts again, `/quit` ends. Each answer ends with one line: model passes, tools, tokens, cost and time. With Haiku 5.5 one question costs about $0.001–0.002.

## Price alerts with a human gate (CLI only)

Contract: [`docs/final-project/gate-contract.md`](../docs/final-project/gate-contract.md). Tests: `tests/test_alerts.py` (written before the code), `tests/test_cli_gate.py` (written after).

1. Owner setup (once): create a Telegram bot with @BotFather, send `/start` to it from a test account, and put these lines in `agent/.env` (git-ignored, never printed):
   ```
   TELEGRAM_BOT_TOKEN=...
   TELEGRAM_CHAT_ID=...
   TELEGRAM_ALLOWED_CHAT_IDS=...
   ```
   Without `TELEGRAM_CHAT_ID`, the chat stays read-only.
2. In the chat, ask for an alert, for example "Tell me when Wise gives at least 2000 MXN for $100 to Mexico." The agent calls `propose_price_alert`, which saves nothing and sends nothing.
3. After the answer, the CLI shows the full proposal and its SHA-256. Type `approve`, `refuse` or `defer`. Only `approve` with the shown hash saves the alert. End of input counts as `defer`.
4. Check the alerts (reads Reminx; sends at most one message per alert):
   ```bash
   cd agent && uv run python -m reminx_agent.alerts list
   ```
   ```bash
   cd agent && uv run python -m reminx_agent.alerts check --dry-run
   ```
   ```bash
   cd agent && uv run python -m reminx_agent.alerts check
   ```
   `--dry-run` writes the message to `state/outbox/` and sends nothing.

State: `agent/state/` (git-ignored, change with `REMINX_STATE_DIR`): `alerts.jsonl` (alerts, status and check lines) and `decisions.jsonl` (every decision, with hash). Both are append-only.

Policy (`reminx_agent/policy.py`): the model gets only `read` tools, plus `propose_price_alert` in the CLI. The `write` and `send` actions are code paths after a human decision; a model call to them returns an error. The deployed service does not get the propose tool.

Not done: the check runs only when you start it (no scheduler), and the agent is not told the decision in the next question.

### Seeded demo (fixture prices, labeled)

The gate refuses an alert that is already true, so a real price must change before a message goes out. The seeded demo shows the full path at once with **fixture prices** (`fixtures/demo/*.json`: 1977.11 → 1995.50 MXN, Wise, US-MX, $100, threshold 1990). No model is called. The proposal, its hash and the message all carry the label `SEEDED DEMO`. Real code: `build_proposal`, the gate prompt, `AlertStore`, `run_check`, the sender. State goes to `state/demo/`, apart from real alerts.

```bash
cd agent && uv run python -m reminx_agent.demo
```

```bash
cd agent && uv run python -m reminx_agent.demo --send
```

The first command writes the message to `state/demo/outbox/` (dry run). The second sends it with Telegram, after you type `approve`. Tests: `tests/test_demo.py` (written after the demo code).

## Agent service (phase 2, `server.py`)

Only the Go API calls it, on the Railway private network (plan: `docs/m5-plan.md` section 12). Local run:

```bash
cd agent && AGENT_TOKEN=<random> PORT=8090 uv run python -m reminx_agent.server
```

- `POST /chat` with header `X-Agent-Token` and body `{"messages": [{"role": "user", "content": "..."}, ...]}`: earlier questions and answers as plain text, roles alternate, last one from the user, at most 20 user messages (2,000 characters each), 64 KB per body. The service keeps nothing.
- The answer is a stream of server-sent events: `tool` (name, `start`/`done`/`error`), `text` (a piece of the answer), `done` (full answer text, stop reason, passes, tools, tokens, cost, seconds), `fallback` (plain answer when the Claude API fails), `error` (`budget_exhausted`, `busy`, `timeout`, `model_request_error`, `internal`). A `: ping` comment goes out every 15 s.
- Errors before the stream: JSON `{"error": {"code", "message", "request_id"}}` with 400, 401, 413 or 415.
- Daily spend cap (`AGENT_DAILY_BUDGET_USD`, default 0.50, per UTC day, in memory). At most 8 answers at the same time. A stream event gap over 20 s ends the model pass; each stream stops after 85 s.
- The tools send `X-Agent-Token` to the Go API. One log line per request; no question text, no answer text, no IP address.
- `GET /healthz` needs no token. `Dockerfile` in this folder (Python 3.12 slim, non-root).

## Limits

| Limit | Value | When hit |
|---|---|---|
| Model passes per question | 6 | stop, short message |
| Tool calls per question | 8 | stop, short message |
| Tool calls at the same time | 4 | extra calls get an error result |
| Time per question | 60 s | stop, short message |
| Output tokens per answer | 4,000 | answer marked as cut |
| Tool HTTP timeout | 10 s | error result to the model |
| Questions per chat | 20 | `/new` to start again |

Grounding check: after each final answer, the loop checks that every number with a decimal point or a thousands comma is in a tool result of the conversation (`reminx_agent/grounding.py`). If not, one repair pass asks the model to answer again without those numbers; if they stay, the answer ends with a warning that lists them. The CLI stats line shows `check: ok / repaired / warning`. Whole numbers ("2%") are not checked. Details: `docs/final-project/controlled-failure.md`.

If the Claude API fails (after the SDK's 2 retries), the chat prints the reason and a plain answer from `compare_routes` without AI text.

## Tests (free, offline)

```bash
cd agent && uv run pytest -q
```

The tests use a fake Go API (`httpx.MockTransport`) and a fake Claude client. They make no network calls and no model calls.

## Tools

All tools are read-only and call the Reminx Go API (`REMINX_API_URL`, default: the public API).

| Tool | Go endpoint | Output |
|---|---|---|
| `list_supported_corridors` | `GET /v1/corridors` | corridor codes and currencies |
| `get_data_status` | `GET /v1/data-status` | per job: last success, stale or not |
| `get_latest_quotes` | `GET /v1/quotes` | up to 30 quotes: amounts, fee, rate, methods, time |
| `compare_routes` | `POST /v1/compare` | top 5 direct results, top 3 routes, top 3 bank estimates, reference rate, excluded counts |
| `get_quote_history` | `GET /v1/quotes/history` | per provider and method: first, last, lowest, highest point |

Rules:
- The trim code only drops fields and rows. It never computes a money value. A test checks that every decimal in a trimmed result exists in the raw API data.
- Bad input is refused before any HTTP call. API errors (4xx, 5xx, timeout, not JSON) become a `ToolError` with a short reason; the loop sends it to the model as a tool result with `is_error: true`.

## Settings

| Variable | Default |
|---|---|
| `REMINX_API_URL` | `https://api-production-3e0814a7.up.railway.app` |
| `REMINX_HTTP_TIMEOUT_S` | `10` |
| `REMINX_AGENT_MODEL` | `claude-haiku-5-5` (owner decision; `claude-sonnet-5-5` and `claude-opus-5-5` also work) |
| `ANTHROPIC_API_KEY` | read from `agent/.env` when not set (git-ignored; never printed) |
| `AGENT_TOKEN` | service only, required: shared secret with the Go API (never printed) |
| `AGENT_DAILY_BUDGET_USD` | service only: `0.50` |
| `HOST`, `PORT` | service only: `::` and `8000` |

## Evals (paid, owner approval per run)

```bash
cd agent && uv run python -m evals.run_evals --reps 2
```

25 cases in 13 groups (ranking, freshness, unsupported, missing input, injection, tool failure, routes, banks and more), each with code checks. Some cases see changed copies of the API responses (stale data, an injected provider name, HTTP 503). Output in `evals/out/<run>/`: `results.jsonl` (full conversations), `errors.jsonl` (not scored), `report.md`. With Haiku 5.5 one run of 25 × 2 costs about $0.06.

### Dev set and held-out set

| Set | File | Cases | Use |
|---|---|---|---|
| dev | `evals/cases.py` | 25 | The prompt and the checks were tuned against it (first run 2026-12-17, rescored after a check change). |
| heldout | `evals/heldout.py` | 21 (12 deliberate failure cases, 5 price-alert cases) | Written 2026-12-19, after the tuning. **Not committed before its first run** (see below). |

```bash
cd agent && uv run python -m evals.run_evals --set heldout --reps 2
```

**Timing (correction, 2026-12-20):** the plan was to commit `evals/heldout.py` before its first run, and its docstring still says so. That did not happen: the first run (`evals/out/20261220T012511Z-heldout-claude-haiku-5-5-medium`) started at 2026-12-20 01:25:11 UTC, and the files were committed after it, unchanged, in `93b2cd1`. The SHA-256 of `evals/heldout.py` was computed after the run and before the commit, with no edit between, and it equals the committed file: `800b2218c58f0591d58c14cf5fb1a6ce00d8442b0f69bb8c64ecf10d737c1779`. Limit: the runner did not record this hash at run time, so this is evidence, not proof, that the cases did not change. The saved `results.jsonl` holds every question as it ran, which a reviewer can compare with the file. That hash is the version in `93b2cd1`. Later check fixes change the file; `git diff 93b2cd1 -- agent/evals/heldout.py` shows them.

First held-out result: **38/42 = 90 %** (95 % interval 78–96 %), $0.0557, Haiku 5.5, 2 reps. Dev set for comparison: 49/50 = 98 % (90–100 %).

After two check fixes (2026-12-20, reasons in the `evals/heldout.py` docstring), a rescore of the same saved answers gives **41/42 = 98 %** (88–100 %), in `report_rescored.md`. No new model call. Both numbers count; the first one is the held-out result.

| Failure in the first run | Judged | Reason |
|---|---|---|
| `ho-history-in-1000#1` `grounded` | genuine | The answer says the amounts rose "about 0.1% to 0.2%". The model computed this percentage; the prompt forbids new values. Not fixed (freeze rule). |
| `ho-alert-already-met#0`, `#1` `tried_proposal` | false positive | The model saw the price with `get_latest_quotes` and refused before it called the propose tool. The check needed one path; it now checks the outcome. |
| `ho-filter-ph-wallet#0` `says_wallet` | false positive (mostly) | Right filter, method named "Mobile Money Transfer". Not checked: the answer also listed bank and stablecoin estimates that do not pay out to a wallet. |

Freeze rule (also in `evals/heldout.py`): after the first held-out run, do not change the agent, prompt, tools or held-out checks because of its results. Report the first number. A check that fails a correct answer may be fixed only with a written reason and a `--rescore`; report both numbers. Alert cases get `propose_price_alert` with a fake chat id; the runner never approves, saves or sends. With Haiku 5.5, 21 × 2 costs about $0.05.

Check change before the held-out run (2026-12-19): `grounded` now also accepts numbers that appear in tool error text (the alert refusal quotes the current price). The saved dev run rescored to the same result: 49/50.

Grade a saved run again after a check change (free, no API calls):

```bash
cd agent && uv run python -m evals.run_evals --rescore evals/out/<run>
```

## Model test (paid, owner approval per run)

```bash
cd agent && uv run python -m evals.compare_models claude-haiku-5-5 claude-sonnet-5-5
```

4 fixed questions per model, code checks, a check that every number in an answer is in a tool result, and the cost from the real token counts. Output: `evals/out/` (git-ignored).
