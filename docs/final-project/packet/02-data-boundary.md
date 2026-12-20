# 2. Data boundary

> **Draft status.** Claude drafted this file on 2026-12-20. The labels follow the five classes of the
> assignment. The owner must check each **unknown** row and each terms-of-use entry.

Previous: [brief](01-brief.md) · Next: [action-surface map](03-action-surface-map.md)

Labels: **public** (anyone can read it), **synthetic** (made for tests), **internal** (the owner's own
configuration and logs), **personal** (about an identifiable person), **unknown** (not yet determined).

## External sources

Full list: [source register](../../source-register.md). Owner approval: [ADR 0002](../../adr/0002-reuse-money-map-sources-hourly.md).

| Source | What Reminx reads | Label | Terms-of-use status |
|---|---|---|---|
| Wise website quote endpoints (v3, v4) | Fees, rates, recipient amounts | public | **unknown.** Website endpoints with no key. The register records owner approval, not a review of Wise's terms. |
| Western Union price catalog | Fees, rates, recipient amounts | public | **unknown.** Same as Wise. |
| exchangerate.fun, open.er-api.com | USD reference rates | public | **unknown.** Not recorded in the register. |
| Exchange order books (Bitso, Mercado Bitcoin, CoinDCX, Coins.ph, Indodax, BtcTurk, Luno, Quidax) | Best bid and depth | public | **unknown** per exchange. Kraken and Coinbase were rejected for terms reasons (register, "Reviewed, not used"). This shows that terms were considered, but not that each used exchange was checked. |
| PublicNode, Solana, TronGrid, mempool.space | Network fees | public | **unknown.** |
| MIT DCI Money Map static data (pinned revision) | Off-ramp fees, chain support, timing estimates | public | **unknown.** License not recorded. See [route timing](../route-timing.md). |

Rules that apply to all sources (README, "Rules"): on HTTP 403, a CAPTCHA or HTML, the job stops that
provider for the run. It never tries to get around a block. Raw payloads are not stored; each row keeps a
sanitized URL and a SHA-256 of the body.

**OWNER:** the assignment says "Respect every site's terms of use". Read the terms of each source above,
or narrow the submission to sources with a documented API (for example the Wise documented quote API,
register source 4). Record the result here.

## Files and stores

| Data | Where | Label | Retention and deletion |
|---|---|---|---|
| Quote, FX, bid and fee rows | Railway Postgres `reminx` | public (derived) | Kept with no limit now. Owner decision 2026-12-16: archive rows older than 30 days in about February 2027 ([retention plan](../../m2-step5-retention-plan.md)). |
| Database backups | Railway bucket | public (derived) | Copies older than 14 days are deleted ([backup README](../../../backup/README.md)). |
| Test fixtures `synthetic-*` | `ingestion/test/fixtures/` | synthetic | In git. |
| Test fixtures `live-*` | `ingestion/test/fixtures/` | public | Recorded provider responses, in git. **OWNER:** confirm that redistribution is permitted. |
| Seeded demo prices | `agent/fixtures/demo/` | synthetic | In git. Labeled `SEEDED DEMO`. |
| Eval questions | `agent/evals/cases.py`, `heldout.py` | synthetic | In git. Fictional people ("my sister in Sao Paulo"). |
| Eval outputs (full conversations) | `agent/evals/out/` | synthetic questions, model output | Git-ignored. **OWNER:** read, then add to the submission as raw evidence. |
| Questions typed in the web or terminal chat | Sent to Anthropic | personal (possible) | The agent service keeps nothing and logs no question or answer text ([M5 plan 12.3](../../m5-plan.md)). Anthropic's retention applies after sending. |
| Go API request log | Railway logs | internal | Method, path, status, duration, request ID. No body, no IP ([middleware.go](../../../backend/internal/httpapi/middleware.go)). Railway log retention applies. |
| Question approval tickets | Go API memory | internal | At most 2 minutes, single use, lost at restart ([comparison gate](../comparison-gate.md)). |
| Alert proposals and decisions | `agent/state/*.jsonl` | internal | Append-only, git-ignored. No question text. Delete the folder by hand to delete them. |
| Telegram bot token and chat ID | `agent/.env` | internal (secret) and personal (chat ID) | Git-ignored. Never printed. The chat is the owner's test account only. |
| Anthropic API key, `AGENT_TOKEN` | `agent/.env`, Railway variables | internal (secret) | Never committed. |

## People

No real user data is in the repository. The only real person is the owner, through the Telegram test
chat. There is no other person whose data Reminx processes, so no consent process is needed.
If a public visitor types personal details into the web chat, that text goes to Anthropic. The page
asks for approval before each question. **OWNER:** confirm what the approval screen says about this.
