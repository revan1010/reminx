# 10. Transfer reflection

> **Draft status.** Claude drafted only the frame and the facts on 2026-12-20. This file is the owner's
> reflection. Every **OWNER** section must be in the owner's own words. The decision below is a
> proposal for the owner to accept, change or reject.

Previous: [audit note](09-audit-note.md) · Packet index: [README](README.md)

## What I will hand to an agent more readily

**OWNER.** Facts that may help: Claude and Codex wrote most adapters, tests and documents; the
contract-before-code order worked for gate 2 (`b507447` before `1a5a53e`); fakes made 268 offline tests possible.

## What I will keep practicing myself

**OWNER.** Facts that may help: the held-out set was not committed before its first run; the controlled
failure was triggered before the prediction was committed; the trigger question was the wrong one (direct
requests made the model refuse; the real risk was implicit summaries).

## The driver's seat

**OWNER:** write three short lists.

- What Claude did:
- What Codex did:
- What I did, and why that part stays mine:

## Decision: ship, narrow, defer or stop

**Proposed: narrow.** Reasons, each with its evidence:

| Reason | Evidence |
|---|---|
| The offline system works from the repository: tests, seeded demo, controlled failure and recovery | [evidence](07-evidence.md), section A |
| Both human gates are bound to a hash and are tested | [gates](05-gates.md) |
| The held-out result is 38/42 first, with one genuine agent failure | [audit note](09-audit-note.md) |
| The live repair pass was never shown with a real model | [controlled-failure.md](../controlled-failure.md), section 6 |
| The terms of use of most sources are **unknown** | [data boundary](02-data-boundary.md) |
| Nobody outside the build has run it yet | STRANGER-RUN.md (**not written**) |

Narrow to: a read-only comparison agent for the owner and invited testers, with the question gate on,
no public promotion, Telegram alerts only to the owner's test chat, and only sources whose terms are confirmed.

**OWNER:** accept, change or reject this decision, and sign with a date.
