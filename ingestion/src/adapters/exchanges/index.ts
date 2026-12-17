// Exchange-bid tasks of the fx job. Each exchange is its own task group, so a
// block on one exchange does not stop the others.

import type { ExchangeBid } from '../../core/contracts.ts';
import { IngestError } from '../../core/errors.ts';
import type { HttpResponse } from '../../core/http.ts';
import { jobRequestKey } from '../../core/keys.ts';
import type { JobTask, TaskContext, TaskOutcome } from '../../core/runner.ts';
import { parseProviderTime } from '../../core/time.ts';
import { BOOK_MARKETS, QUIDAX_TICKERS_URL, type BookMarket } from './markets.ts';
import { EXCHANGE_PARSER_VERSION, positiveDecimal, record, summarizeBook } from './parse.ts';

const ref = (r: HttpResponse) => `${r.sanitizedUrl}#sha256=${r.bodySha256}`;

/** Reads one public book into one best-bid row. */
export async function collectBook(m: BookMarket, ctx: Pick<TaskContext, 'http' | 'signal' | 'now' | 'retry'>): Promise<ExchangeBid> {
  const observedAt = ctx.now();
  const r = await ctx.retry(() => ctx.http.request({ method: 'GET', url: m.url, endpoint: m.endpoint }, ctx.signal));
  const book = m.read(r.json);
  const s = summarizeBook(book.bids, m.endpoint);
  return {
    providerSlug: m.exchange, asset: m.asset, quoteCurrency: m.currency, marketSymbol: m.marketSymbol, priceType: 'best_bid',
    bestBid: s.bestBid, bidDepthBase: s.depth, bidLevels: s.levels,
    providerTimestamp: parseProviderTime(book.timestamp, observedAt), observedAt,
    // The query string holds the pair, and sanitizedUrl drops it; keep it in the ref.
    sourceRef: `${ref(r)}#${m.marketSymbol}`, parserVersion: EXCHANGE_PARSER_VERSION,
  };
}

/**
 * Quidax: one tickers request. USDT-NGN = usdtngn.buy (a best bid; no depth).
 * USDC-NGN = usdcusdt.buy × usdtngn.buy, so price_type = 'derived_bid'.
 */
export async function collectQuidax(ctx: Pick<TaskContext, 'http' | 'signal' | 'now' | 'retry'>): Promise<{ bids: ExchangeBid[]; warnings: IngestError[] }> {
  const observedAt = ctx.now();
  const r = await ctx.retry(() => ctx.http.request({ method: 'GET', url: QUIDAX_TICKERS_URL, endpoint: 'quidax_tickers' }, ctx.signal));
  const data = record(record(r.json).data);
  const ticker = (k: string) => record(record(data[k]).ticker);
  const usdtNgn = positiveDecimal(ticker('usdtngn').buy);
  const usdcUsdt = positiveDecimal(ticker('usdcusdt').buy);
  if (!usdtNgn) throw new IngestError('invalid_payload', 'quidax_tickers: no usdtngn buy price');
  const providerTimestamp = parseProviderTime(ticker('usdtngn').at ?? record(data.usdtngn).at, observedAt);
  const base = { providerSlug: 'quidax', quoteCurrency: 'NGN', bidDepthBase: null, bidLevels: null, providerTimestamp, observedAt, sourceRef: ref(r), parserVersion: EXCHANGE_PARSER_VERSION };
  const bids: ExchangeBid[] = [{ ...base, asset: 'USDT', marketSymbol: 'usdtngn', priceType: 'best_bid', bestBid: usdtNgn.toString() }];
  const warnings: IngestError[] = [];
  if (usdcUsdt) {
    bids.push({ ...base, asset: 'USDC', marketSymbol: 'usdcusdt*usdtngn', priceType: 'derived_bid', bestBid: usdcUsdt.mul(usdtNgn).toString() });
  } else {
    warnings.push(new IngestError('invalid_payload', 'quidax_tickers: no usdcusdt buy price; USDC-NGN not derived'));
  }
  return { bids, warnings };
}

async function store(ctx: TaskContext, providerSlug: string, bids: ExchangeBid[], warnings: IngestError[] = []): Promise<TaskOutcome> {
  // Look up the ID first: a second connection inside the transaction deadlocks on PGlite.
  const providerId = await ctx.repo.lookupProviderId(providerSlug);
  const stored = await ctx.write((tx) => ctx.repo.insertExchangeBids(tx, { runId: ctx.runId, providerId, dataOrigin: ctx.dataOrigin }, bids));
  return { stored, accepted: bids.length, rejected: 0, warnings };
}

/** 18 tasks: 17 order books (16 stablecoin + ETH-BRL) + 1 Quidax tickers request. */
export function exchangeBidTasks(markets: readonly BookMarket[] = BOOK_MARKETS): JobTask[] {
  const books: JobTask[] = markets.map((m) => ({
    label: `${m.exchange} ${m.asset}-${m.currency}`,
    group: m.exchange,
    providerSlug: m.exchange,
    requestKey: jobRequestKey('fx:bid', m.exchange, m.asset, m.currency),
    run: async (ctx) => store(ctx, m.exchange, [await collectBook(m, ctx)]),
  }));
  const quidax: JobTask = {
    label: 'quidax USDT/USDC-NGN',
    group: 'quidax',
    providerSlug: 'quidax',
    requestKey: jobRequestKey('fx:bid', 'quidax', 'NGN'),
    async run(ctx) {
      const { bids, warnings } = await collectQuidax(ctx);
      return store(ctx, 'quidax', bids, warnings);
    },
  };
  return [...books, quidax];
}
