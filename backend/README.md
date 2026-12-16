# Reminx API (Go)

Read-only HTTP API over the Reminx database. M3. It runs locally only; it is not deployed.

- Contract: [`openapi.yaml`](openapi.yaml)
- Plan: [`../docs/m3-plan.md`](../docs/m3-plan.md)

## Endpoints

| Endpoint | What it gives |
|---|---|
| `GET /healthz` | The process is alive. |
| `GET /readyz` | The database answers (2 s timeout). |
| `GET /v1/providers` | All providers. |
| `GET /v1/corridors` | All corridors. |
| `GET /v1/data-status` | Newest run, last success and `stale` per job. |
| `GET /v1/quotes?corridor=US-IN` | The latest quote per provider, amount and variant (last 7 days). |
| `GET /v1/quotes/history?corridor=US-IN&amount=100` | Quotes in a time range (default 24 hours, maximum 31 days), newest first. |

Rules: money is a decimal string; `null` means unknown; times are UTC; only live data; errors are `{"error": {"code", "message", "request_id"}}`; pages use `limit` (1–200, default 50) and `cursor` (`next_cursor` of the previous page).

## Run

Requires Go 1.27 and a PostgreSQL database with the migrations in `../database/migrations/`.

```bash
DATABASE_URL='postgres:///reminx_dev?host=/tmp' go run ./cmd/api
```

| Variable | Default | Note |
|---|---|---|
| `DATABASE_URL` | — (required) | Secret. Never commit it. It is never logged. |
| `PORT` | `8080` | |

Stop with Ctrl+C (graceful shutdown, 10 s).

## Test

```bash
go test ./...
```

- Integration tests create a temporary database on a local PostgreSQL server, apply all migrations, and drop it after the test.
- Server: `REMINX_TEST_ADMIN_URL` (default `postgres:///postgres?host=/tmp`, the Homebrew socket). If no server answers, those tests are skipped.
- `openapi_test.go` fails if a route or a quote field is missing from `openapi.yaml`.

## Layout

| Path | Content |
|---|---|
| `cmd/api/` | Start, config, database pool, graceful shutdown |
| `internal/config/` | Environment settings |
| `internal/httpapi/` | Routes, handlers, parameter checks, middleware (request ID, logs, errors) |
| `internal/store/` | Read-only, parameterized SQL (pgx v5) |
| `internal/testdb/` | Temporary test database |
