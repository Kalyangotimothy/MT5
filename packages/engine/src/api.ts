import type { Candle, Timeframe } from './market';

/** What the price server sends. Prices are in points and times in milliseconds since 1970. */

export type SymbolInfo = {
  symbol: string;
  name: string;
  digits: number;
  spread: number;
  bid: number;
  updatedAt: number;
  /** Today's candle, which quote lists take the daily change, high and low from. */
  day: Candle;
};

/** `GET /v1/symbols`, and the first message on `/v1/live`. */
export type SymbolsMessage = { type: 'symbols'; practice: true; symbols: SymbolInfo[] };

/** Sent on `/v1/live` after every tick. */
export type PricesMessage = { type: 'prices'; practice: true; time: number; bids: Record<string, number> };

/** `GET /v1/candles`, oldest candle first. */
export type CandlesReply = { practice: true; symbol: string; timeframe: Timeframe; candles: Candle[] };
