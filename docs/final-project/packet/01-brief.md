# 1. Brief

> **Draft status.** Claude drafted this file on 2026-12-20 from the existing repository documents.
> Text marked **OWNER** must come from the owner. Do not submit it with these markers.

Next: [data boundary](02-data-boundary.md) · Packet index: [README](README.md)

## The need

A person who sends money from the United States to another country cannot easily see how much the
recipient will get from each provider and method. Fees and exchange-rate markups are in different places.
Quotes change during the day. Stablecoin routes add more steps (on-ramp, network fee, exchange bid, off-ramp).

Reminx collects timestamped, indicative quotes and compares them. The agent answers questions such as
"Cheapest way to send $200 to the Philippines?" from Reminx data only.
Source: [product design, section 1](../../../REMINX_PRODUCT_DESIGN.md).

## Who owns it

The owner is the student who built the project (**OWNER: name as it appears in the course**).
The owner approves each source, each deployment, each paid model run and each price alert.

## Who is affected

| Who | How |
|---|---|
| A person who asks a question (sender) | Gets an indicative comparison. A wrong number can make them pick a more expensive provider. |
| The recipient | Receives less money if the sender picks badly. The recipient never uses Reminx. |
| Providers (Wise, Western Union, exchanges) | Their public quote endpoints are called each hour. A wrong comparison can misrepresent them. |
| The owner | Pays for the Claude API, Railway and the Telegram bot. Is responsible for each sent message. |

## What success looks like

These are the targets. The [evidence](07-evidence.md) file says which were met.

1. Every money value in an answer comes from a tool result, or the answer shows a warning.
2. The agent refuses or asks when a question is outside its data (unsupported corridor, missing amount, a request to send money).
3. No model call happens before a person approves the question. No alert message goes out before a person approves the exact proposal.
4. A stranger can run the tests and the seeded demo from a fresh clone with no account and no key.

## What it is not for

- It does not send, hold or exchange money. It has no payment, wallet, custody or trading function.
- It does not give investment or financial advice and does not predict prices.
- Quotes are indicative. They are not locked or executable prices.
- It does not collect personal data about senders or recipients.

## When it would be inappropriate

- When a person must have an exact, guaranteed amount (for example a legal or medical payment with a deadline). Reminx data can be up to two hours old.
- When the sources' terms of use do not permit automated collection. See [data boundary](02-data-boundary.md).
- For corridors or amounts outside the 10 corridors and 9 amounts that Reminx collects. The agent must refuse these.
- As a public service without the owner's spend and rate limits.

## Change since the October pitch

**OWNER:** state what the October pitch was and how the project changed. The assignment requires this.
Repository facts that can help: the product design is dated 2026-12-15; the agent (M5) started on
2026-12-17; the price-alert gate was added on 2026-12-19; the question-approval gate on 2026-12-20.
