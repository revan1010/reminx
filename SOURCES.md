# SOURCES

> **Draft status.** Claude (Claude Code, Opus 5.5) drafted this file on 2026-12-20 from the repository:
> commit messages, documents that name their author, and the installed dependency metadata.
> Sections marked **OWNER** need the owner's own statement. Remove this note before submission.

## 1. What I wrote, and what AI tools contributed

The repository does not record authorship line by line. These rows say only what the documents and
commits state. **OWNER:** correct each row, and add what you wrote yourself.

| Part | What the repository records | OWNER: your part |
|---|---|---|
| Product design ([REMINX_PRODUCT_DESIGN.md](REMINX_PRODUCT_DESIGN.md)) | Dated 2026-12-15. Author not recorded. | |
| Plans and decisions (`docs/m*-plan.md`, `docs/adr/`) | Written as proposals; each records "owner approved" or "owner decision" | |
| Ingestion (`ingestion/`), Go API (`backend/`), web (`web/`) | Author not recorded in the files | |
| Agent loop, tools, policy, evals (`agent/`) | Commit messages and docs describe the work; author not recorded | |
| [Implementation log](docs/implementation-log.md) | Written in the third person ("owner approved") | |
| [Price-alert gate contract](docs/final-project/gate-contract.md) | "Claude drafted the original contract" | |
| [Controlled failure](docs/final-project/controlled-failure.md) | "Claude drafted the prediction"; recovery "implemented … by Claude"; the owner ran the live trigger | |
| [Comparison approval contract](docs/final-project/comparison-gate.md) | "Codex wrote this contract and regression tests" | |
| [Review evidence](docs/final-project/review-evidence.md), commit `94bd97b` | "Codex made the local changes and ran these checks" | |
| [Route timing](docs/final-project/route-timing.md) | Codex (the file says "Codex did not verify them with providers") | |
| [Final-project packet](docs/final-project/packet/README.md), commit `ebca485` | Claude drafted all ten files on 2026-12-20; OWNER sections open | |
| This file and [FRICTIONAL.md](FRICTIONAL.md) | Claude drafted the frame on 2026-12-20 | |

AI tools used:

- **Claude** (Anthropic), through Claude Code. Model versions: **OWNER** (this draft was written with Opus 5.5).
- **Codex** (OpenAI). Version: **OWNER**.
- **Claude Haiku 5.5** is also a runtime part of the product: the agent's default model (`claude-haiku-5-5`, owner decision 2026-12-17).

What the owner decided (recorded in the implementation log as "owner decision" or "owner approved"):
the source list (ADR 0002), Railway only (ADR 0003), a public repository, removal of CoinGecko,
Haiku 5.5 as the default model, each paid run, each production change and each deploy.

## 2. Data sources

Full list with endpoints: [source register](docs/source-register.md). Labels and terms status:
[data boundary](docs/final-project/packet/02-data-boundary.md).

| Source | Use | Terms / license status |
|---|---|---|
| Wise, Western Union quote endpoints | Remittance quotes | **unknown** (not reviewed in writing) |
| exchangerate.fun, open.er-api.com | Reference FX rates | **unknown** |
| Bitso, Mercado Bitcoin, CoinDCX, Coins.ph Pro, Indodax, BtcTurk, Luno, Quidax | Stablecoin bids | **unknown** per exchange |
| PublicNode, Solana RPC, TronGrid, mempool.space | Network fees | **unknown** |
| MIT DCI Money Map static data and method catalog (timing data at revision `9d8894b`, see [route timing](docs/final-project/route-timing.md); other files see [static data](docs/m4b-static-data.md)) | Route fees, chain support, timing estimates | **No license file** in that repository ([prior-art review](docs/prior-art-payments-dashboard.md), section 1). Reminx wrote new code. It uses facts from the static files. **OWNER:** confirm that this use is permitted, or record the permission. |

Reviewed and not used for terms reasons: Kraken, Coinbase Exchange ([source register](docs/source-register.md)).

## 3. Third-party software (direct dependencies)

Versions and licenses read from the installed packages on 2026-12-20.

| Package | Version | License | Where |
|---|---|---|---|
| anthropic (Python SDK) | 2.22.0 | Apache-2.0 | agent |
| httpx | 0.29.0 | BSD-3-Clause | agent |
| starlette | 1.10.0 | BSD-3-Clause | agent |
| uvicorn | 0.58.0 | BSD-3-Clause | agent |
| pytest (dev) | 9.2.0 | MIT | agent |
| github.com/jackc/pgx/v5 | 5.13.0 | MIT | backend |
| pg | 8.23.1 | MIT | ingestion |
| decimal.js | 10.6.0 | MIT | ingestion, web |
| @electric-sql/pglite (dev) | 0.6.3 | Apache-2.0 | ingestion |
| next | 16.5.3 | MIT | web |
| react, react-dom | 19.3.1 | MIT | web |
| react-markdown | 10.1.0 | MIT | web |
| remark-gfm | 4.0.1 | MIT | web |
| vitest (dev) | 5.1.2 | MIT | web |
| typescript (dev) | 6.0.3 (web), 7.0.2 (ingestion) | Apache-2.0 | web, ingestion |

Transitive dependencies are pinned in `agent/uv.lock`, `backend/go.sum`, `ingestion/package-lock.json`
and `web/package-lock.json`. Their licenses were not checked one by one.

Hosting and services: Railway (Postgres, services, cron), Anthropic API, Telegram Bot API.

## 4. This repository's own license

The repository has **no LICENSE file**. **OWNER:** choose a license or state "all rights reserved".
