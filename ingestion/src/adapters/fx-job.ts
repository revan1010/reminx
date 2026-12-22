// The fx job: the interbank task first, then the exchange-bid tasks.
// Runs under the advisory lock 'fx'.

import { CORRIDORS } from '../config.ts';
import { endpointFixtureResolver } from '../core/fixture-http.ts';
import type { JobTask } from '../core/runner.ts';
import { exchangeBidTasks } from './exchanges/index.ts';
import { BOOK_MARKETS } from './exchanges/markets.ts';
import { interbankTask } from './interbank/index.ts';

export const FX_JOB_KEY = 'fx';

/** The 10 corridor currencies. */
export const FX_CURRENCIES: readonly string[] = [...new Set(CORRIDORS.map((c) => c.destinationCurrency))];

/**
 * The fx tasks. `skipExchanges` removes every book of those exchanges, for
 * example one that blocks the host's IP addresses. An unknown name is an error.
 */
export function fxTasks(skipExchanges: readonly string[] = []): JobTask[] {
  const known = new Set(BOOK_MARKETS.map((m) => m.exchange));
  const unknown = skipExchanges.filter((x) => !known.has(x));
  if (unknown.length > 0) throw new Error(`FX_SKIP_EXCHANGES has unknown exchange(s): ${unknown.join(', ')}. Known: ${[...known].join(', ')}`);
  const skip = new Set(skipExchanges);
  return [interbankTask(FX_CURRENCIES), ...exchangeBidTasks(BOOK_MARKETS.filter((m) => !skip.has(m.exchange)))];
}

/** Kept for callers of step 6; the resolver now lives in core. */
export const fxFixtureResolver = endpointFixtureResolver;
