# Reminx

Reminx compares the cost of sending money across borders. It does not transfer money.
The Python agent selects tools, reads quotes from a Go API and checks numbers in its answers.
The web and terminal chats require approval before each question.
The command line also supports Telegram price alerts. A person must approve each alert.

## Run the final project offline

You need macOS or Linux, `git` and [uv](https://docs.astral.sh/uv/).
You do not need to install Python: uv downloads Python 3.12 for the `agent/` folder.
The first setup needs internet access to download Python and the packages.
The tests and the demo need no account, API key or database.

Clone the whole repository, not only the `agent/` folder: one agent test reads a file in `ingestion/`.

```bash
git clone https://github.com/revan1010/reminx.git
cd reminx
cd agent
uv sync --locked
uv run --locked pytest -q
uv run --locked python -m reminx_agent.demo
```

Inspect the **SEEDED DEMO** proposal. Enter `approve`, `refuse` or `defer`.
Approval creates a local preview when the synthetic quote changes from 1977.11 to 1995.50 MXN.
The threshold is 1990 MXN. The default demo sends no message. Refusal and deferral create no alert.
The demo uses a scripted price change. It does not call Claude.

How to read the demo output after `approve`:

- `"outcome": "preview"` means success. The check found the price condition true and wrote the message
  to a local file (`agent/state/demo/run-*/outbox/`) instead of sending it. "No confirmed delivery" means only that nothing was sent.
- The message text in the proposal contains `{recipient_amount}`, `{quote_id}` and `{observed_at}`.
  These are not errors. The message is a template, and these fields are filled from the price data when the message is written.

To compare the scripted failure and recovery, stay in `agent/` and run both commands.
In this test a scripted (fake) model calculates a difference and a percent itself. The numbers are correct
arithmetic, but they are in no tool result, so a person cannot check them against Reminx data. The agent's
rule is to show only numbers from the data. The first command shows the answer without the check.
The second shows how the check catches the numbers and asks for a repaired answer.

```bash
uv run --locked python -m evals.controlled_failure --offline --no-recovery
uv run --locked python -m evals.controlled_failure --offline
```

| What to inspect | Where to start |
|---|---|
| Agent loop, state and limits | [Agent.ask](agent/reminx_agent/loop.py) |
| Model permissions and read tools | [Policy](agent/reminx_agent/policy.py) and [tools](agent/reminx_agent/tools.py) |
| Review a comparison before Claude receives it | [Approval contract](docs/final-project/comparison-gate.md) and [local web simulation](web/README.md) |
| Stablecoin duration estimates | [Timing sources and limits](docs/final-project/route-timing.md) |
| Human decision and delivery | [Gate contract](docs/final-project/gate-contract.md) and [alert checks](agent/reminx_agent/alerts.py) |
| Failure, recovery and limits | [Controlled failure](docs/final-project/controlled-failure.md) |
| Tests run and remaining risks | [Review evidence](docs/final-project/review-evidence.md) |
| Live setup and historical evaluation results | [Agent guide](agent/README.md) |

Keep `agent/.env`, `agent/state/` and raw conversation logs private.
Use synthetic inputs. The live chat transmits user text to Anthropic and incurs costs.

## Platform and ingestion reference

The remaining instructions describe the data pipeline. The offline agent demo does not require Railway.

## Repository

| Path | Content |
|---|---|
| `agent/` | Python agent, evaluation cases, seeded demo and tests |
| `web/` | Web dashboard and chat |
| `REMINX_PRODUCT_DESIGN.md` | Product and technical design |
| `docs/` | Source register, ADRs, M1 plan, implementation log, Money Map review |
| `database/migrations/` | Versioned SQL. This is the schema source of truth. |
| `database/proofs/m1-proof.sql` | Read-only SQL proof (history, no duplicates, labelling) |
| `ingestion/` | TypeScript ingestion jobs (Node 26, no build step) |
| `backend/` | Read-only Go API (M3). See `backend/README.md` and `backend/openapi.yaml`. |
| `backup/` | Daily database backup job and restore guide |
| `scripts/m1-demo.sh` | M1 demo: fixture runs on `reminx_dev`, then the SQL proof |

## Prerequisites

- Node 26 or later (`node -v`)
- Railway CLI, logged in, linked to project `reminx` (`railway status`)
- A registered SSH key (`railway ssh keys add`)
- `psql` (optional, for manual queries)

## Setup

1. Install the dependencies:
   ```bash
   cd ingestion && npm ci
   ```
2. Open the database tunnel in a separate terminal, and keep it open:
   ```bash
   railway connect Postgres --tunnel-only --port 55432
   ```
3. Copy `.env.example` to `ingestion/.env`. Set `DATABASE_URL` to the password that the tunnel shows. Use `reminx_dev` for trials and `reminx` for real runs. Never commit `.env`.

## Commands (run in `ingestion/`)

| Command | Function |
|---|---|
| `npm test` | All offline tests. They use PGlite and make no network calls. |
| `npm run typecheck` | TypeScript type check |
| `npm run migrate` | Applies new migrations to `DATABASE_URL` |
| `npm run collect -- --job remittance:wise --fixture` | Runs the full pipeline with synthetic fixtures. Rows get the label `fixture`. |
| `npm run collect -- --job remittance:wise --live --corridor US-IN --amount 100` | **Live** collection (calls the provider) |
| `npm run collect -- --job fx --live` | **Live** interbank rates + exchange bids (about 19 requests) |
| `npm run collect -- --job network-fees --live` | **Live** on-chain fees (9 requests) |

Jobs:

| Job | Sources | Requests per run | Rows per run |
|---|---|---|---|
| `remittance:wise` | Wise v3 quotes + v4 comparisons (ACH) | 3 per corridor × amount | about 5 per corridor × amount |
| `remittance:western_union` | Western Union price catalog | 1 per corridor × amount | about 12 per corridor × amount |
| `fx` | exchangerate.fun (fallback open.er-api.com), 8 exchanges' public order books | 18 | 10 rates + 18 bids |
| `network-fees` | PublicNode EVM RPCs, Solana RPC, TronGrid, mempool.space | 9 | 8 |

- `--corridor` and `--amount` accept comma-separated lists (remittance jobs only). With no filter, a live run uses all 10 corridors × 9 amounts.
- `--run-id <uuid>` retries a run with no duplicate rows.
- `--record` (live only) saves each response as `test/fixtures/<dir>/live-<date>-*.json`, with no extra request.
- Each job takes its own lock (the job name). A second copy exits with code `3`.
- Exit codes: `0` success, `2` partial, `1` failed, `3` skipped (another run holds the lock), `64` usage error.

## Schema (summary)

| Table | Content |
|---|---|
| `providers`, `corridors` | Reference data (seeded by migration 0001) |
| `ingestion_runs` | One row per run: job, live/fixture, status, counters |
| `ingestion_errors` | Failures and rejected variants, with a category |
| `quote_observations` | One row per run × request × payment variant. Money is `NUMERIC`. NULL means unknown. `amount_basis` says if the fee is inside the amount (Wise, `sender_total`) or on top (WU, `send_principal`). Do not compare these rows directly. |
| `fx_reference_rates` | One row per run × source × currency (USD base). `is_fallback` = the daily fallback source was used. |
| `exchange_bids` | One row per run × exchange × asset (USDC/USDT, and ETH for ETH-BRL) × currency: best bid, visible depth, levels. Quidax supplies only the direct USDT/NGN order book. Luno supplies both USDC/NGN and USDT/NGN. Route comparisons and history exclude legacy derived bids. ETH-BRL (Mercado Bitcoin) gives ETH/USD = bid ÷ interbank BRL, for M4b. |
| `onramp_fees`, `send_fees`, `offramp_fees`, `ramp_chains` | M4b static route data (migration 0005): Coinbase on-ramp and send fees, off-ramp fees, and the chains each route can use. Hand-kept, with `checked_on` and `source` per row (`docs/m4b-static-data.md`). |
| `network_fee_observations` | One row per run × chain × transfer kind. Fee in base units and native units. **No USD value** (no token price source). `is_complete = false` when an L2's L1 fee was missing. |

Example query: the latest live quotes for US-IN at 100 USD:
```sql
SELECT DISTINCT ON (p.slug, q.variant_key)
       p.slug, q.pay_in_code, q.pay_out_code, q.sender_total, q.fee_amount, q.recipient_amount, q.observed_at
  FROM quote_observations q
  JOIN providers p ON p.id = q.provider_id
  JOIN corridors c ON c.id = q.corridor_id
 WHERE c.code = 'US-IN' AND q.requested_amount = 100
   AND q.data_origin = 'live' AND q.quality_status = 'ok'
 ORDER BY p.slug, q.variant_key, q.observed_at DESC;
```

Example query: the latest live USDT bids against the interbank rate:
```sql
SELECT DISTINCT ON (p.slug, b.quote_currency)
       p.slug, b.quote_currency, b.best_bid, r.rate AS interbank,
       round((b.best_bid / r.rate - 1) * 100, 2) AS premium_pct, b.observed_at
  FROM exchange_bids b
  JOIN providers p ON p.id = b.provider_id
  JOIN fx_reference_rates r ON r.run_id = b.run_id AND r.quote_currency = b.quote_currency
 WHERE b.asset = 'USDT' AND b.data_origin = 'live'
 ORDER BY p.slug, b.quote_currency, b.observed_at DESC;
```

## Demo and proof

With the tunnel open and `DATABASE_URL` pointing to `reminx_dev`:
```bash
scripts/m1-demo.sh
```
It runs the tests, two fixture runs per job, one reprocessed run, and `database/proofs/m1-proof.sql`. It makes no provider calls and refuses any database other than `reminx_dev`. Last output: `docs/m1-demo.md`.

## Rules
- Fixture rows are never shown as real data (`data_origin`, `source_ref = fixture://…`).
- On HTTP 403, a CAPTCHA or an HTML response, the job stops that provider (its task group) for the run. Other providers in the same job continue. It never tries to get around a block (no browser user-agent, no proxies).
- Raw payloads are not stored. Each row keeps a sanitized URL and the SHA-256 of the response body.
