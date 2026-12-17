# Reminx agent (M5)

A read-only Python agent that answers remittance questions with Reminx data. Plan: [`docs/m5-plan.md`](../docs/m5-plan.md).

Status: **step 5a-1** (tools and unit tests). No model calls yet; the loop and the CLI come in step 5a-2.

## Setup

Needs [`uv`](https://docs.astral.sh/uv/) (`brew install uv`). `uv` gets Python 3.12 for this folder only.

```bash
cd agent && uv sync
```

## Tests (free, offline)

```bash
cd agent && uv run pytest -q
```

The tests use a fake Go API (`httpx.MockTransport`). They make no network calls and no model calls.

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
| `REMINX_AGENT_MODEL` | `claude-opus-5-5` (used from step 5a-2) |
