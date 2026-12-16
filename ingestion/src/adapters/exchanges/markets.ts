// One entry per exchange: how to build the request and read the book.
// Order-book shapes follow Money Map scripts/lib/exchange-bids.ts.

import type { StablecoinAsset } from '../../core/contracts.ts';
import { parseBidLevels, record, type BidLevel } from './parse.ts';

export interface BookMarket {
  exchange: string; // providers.slug
  currency: string;
  asset: StablecoinAsset;
  /** The exchange's own pair name, e.g. 'usd_mxn'. */
  marketSymbol: string;
  url: string;
  /** Unique per request; also the fixture name: synthetic-<endpoint>.json */
  endpoint: string;
  read(json: unknown): { bids: BidLevel[]; timestamp: unknown };
}

type Spec = {
  exchange: string;
  currencies: string[];
  symbol(asset: StablecoinAsset, ccy: string): string;
  url(symbol: string): string;
  read(json: unknown): { bids: BidLevel[]; timestamp: unknown };
};

const lower = (s: string) => s.toLowerCase();

const SPECS: Spec[] = [
  {
    exchange: 'bitso',
    currencies: ['MXN', 'ARS'],
    // Bitso's USD book is the USDC off-ramp.
    symbol: (a, c) => `${a === 'USDC' ? 'usd' : 'usdt'}_${lower(c)}`,
    url: (s) => `https://api.bitso.com/v3/order_book?book=${s}&aggregate=true`,
    read: (j) => {
      const p = record(record(j).payload);
      return { bids: parseBidLevels(p.bids, 'object'), timestamp: p.updated_at };
    },
  },
  {
    exchange: 'mercado_bitcoin',
    currencies: ['BRL'],
    symbol: (a, c) => `${a}-${c}`,
    url: (s) => `https://api.mercadobitcoin.net/api/v4/${s}/orderbook?limit=100`,
    read: (j) => {
      const p = record(j);
      return { bids: parseBidLevels(p.bids, 'tuple'), timestamp: p.timestamp };
    },
  },
  {
    exchange: 'coindcx',
    currencies: ['INR'],
    symbol: (a, c) => `I-${a}_${c}`,
    url: (s) => `https://api.coindcx.com/market_data/orderbook?pair=${s}`,
    read: (j) => {
      const p = record(j);
      return { bids: parseBidLevels(p.bids, 'map'), timestamp: p.timestamp };
    },
  },
  {
    exchange: 'coins_pro',
    currencies: ['PHP'],
    symbol: (a, c) => `${a}${c}`,
    url: (s) => `https://api.pro.coins.ph/openapi/quote/v1/depth?symbol=${s}&limit=200`,
    read: (j) => ({ bids: parseBidLevels(record(j).bids, 'tuple'), timestamp: undefined }),
  },
  {
    exchange: 'indodax',
    currencies: ['IDR'],
    symbol: (a, c) => `${lower(a)}${lower(c)}`,
    url: (s) => `https://indodax.com/api/depth/${s}`,
    read: (j) => ({ bids: parseBidLevels(record(j).buy, 'tuple'), timestamp: undefined }),
  },
  {
    exchange: 'btcturk',
    currencies: ['TRY'],
    symbol: (a, c) => `${a}${c}`,
    url: (s) => `https://api.btcturk.com/api/v2/orderbook?pairSymbol=${s}&limit=100`,
    read: (j) => {
      const d = record(record(j).data);
      return { bids: parseBidLevels(d.bids, 'tuple'), timestamp: d.timestamp };
    },
  },
  {
    exchange: 'luno',
    currencies: ['NGN'],
    symbol: (a, c) => `${a}${c}`,
    url: (s) => `https://api.luno.com/api/1/orderbook_top?pair=${s}`,
    read: (j) => {
      const p = record(j);
      return { bids: parseBidLevels(p.bids, 'object', 'volume'), timestamp: p.timestamp };
    },
  },
];

const ASSETS: StablecoinAsset[] = ['USDC', 'USDT'];

/** 16 order-book requests: 7 exchanges, 8 currencies, 2 assets. Quidax is separate. */
export const BOOK_MARKETS: readonly BookMarket[] = SPECS.flatMap((s) =>
  s.currencies.flatMap((currency) =>
    ASSETS.map((asset) => {
      const marketSymbol = s.symbol(asset, currency);
      return {
        exchange: s.exchange, currency, asset, marketSymbol, url: s.url(marketSymbol),
        endpoint: `${s.exchange}_${lower(marketSymbol).replace(/[^a-z0-9]+/g, '_')}`, read: s.read,
      };
    }),
  ),
);

export const QUIDAX_TICKERS_URL = 'https://app.quidax.io/api/v1/markets/tickers';
