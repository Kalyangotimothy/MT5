import { instrument, SYMBOLS } from './instruments';

/** A simulated market. Every price in here is invented by this code; nothing is downloaded. */

export const TIMEFRAMES = ['M1', 'M5', 'M15', 'H1', 'H4', 'D1'] as const;
export type Timeframe = (typeof TIMEFRAMES)[number];

const MINUTE = 60_000;
const DAY = 1440 * MINUTE;
export const TIMEFRAME_MS: Record<Timeframe, number> = {
  M1: MINUTE,
  M5: 5 * MINUTE,
  M15: 15 * MINUTE,
  H1: 60 * MINUTE,
  H4: 240 * MINUTE,
  D1: DAY,
};

export const BARS_KEPT = 120;

/** Prices are in points. */
export type Candle = { t: number; o: number; h: number; l: number; c: number };
export type SymbolMarket = {
  bid: number;
  /** 1 when the last change was up, -1 when it was down. */
  direction: 1 | -1;
  updatedAt: number;
  candles: Record<Timeframe, Candle[]>;
};
export type Market = Record<string, SymbolMarket>;
export type Random = () => number;

/** Roughly normal, mean 0, standard deviation 1. */
export function normal(random: Random): number {
  let sum = 0;
  for (let i = 0; i < 6; i++) sum += random();
  return (sum - 3) * Math.SQRT2;
}

/** One random draw per symbol for `tickMarket`. About three in ten ticks leave a price where it was. */
export function drawShocks(random: Random): number[] {
  return SYMBOLS.map(() => (random() < 0.3 ? 0 : normal(random)));
}

export function askOf(symbol: string, bid: number): number {
  return bid + instrument(symbol).spread;
}

export const barStart = (time: number, size: number) => Math.floor(time / size) * size;

/**
 * Walks backwards from the current price, in 1-minute bars for the last ten
 * hours and 15-minute bars before that. All timeframes are built from this one
 * series, so they agree with each other.
 */
function inventPast(symbol: string, bid: number, now: number, random: Random): Candle[] {
  const { dailyMove } = instrument(symbol);
  const fineFrom = barStart(now - 600 * MINUTE, 15 * MINUTE);
  const oldest = barStart(now, DAY) - (BARS_KEPT - 1) * DAY;
  const bars: Candle[] = [];
  let close = bid;
  let t = barStart(now, MINUTE);
  while (t >= oldest) {
    const size = t >= fineFrom ? MINUTE : 15 * MINUTE;
    const move = dailyMove * Math.sqrt(size / DAY);
    const open = close * Math.exp(-normal(random) * move);
    const wick = () => random() * move * 0.5;
    bars.push({
      t,
      o: Math.round(open),
      h: Math.round(Math.max(open, close) * (1 + wick())),
      l: Math.round(Math.min(open, close) * (1 - wick())),
      c: Math.round(close),
    });
    close = open;
    t -= t > fineFrom ? MINUTE : 15 * MINUTE;
  }
  return bars.reverse();
}

function group(bars: Candle[], size: number): Candle[] {
  const out: Candle[] = [];
  for (const bar of bars) {
    const t = barStart(bar.t, size);
    const last = out[out.length - 1];
    if (last && last.t === t) {
      last.h = Math.max(last.h, bar.h);
      last.l = Math.min(last.l, bar.l);
      last.c = bar.c;
    } else {
      out.push({ ...bar, t });
    }
  }
  return out.slice(-BARS_KEPT);
}

/** Starts a market. `prices` carries on from the prices saved last time. */
export function createMarket(now: number, random: Random, prices: Record<string, number> = {}): Market {
  const market: Market = {};
  for (const symbol of SYMBOLS) {
    const bid = prices[symbol] ?? instrument(symbol).startPrice;
    const past = inventPast(symbol, bid, now, random);
    const candles = {} as Record<Timeframe, Candle[]>;
    for (const frame of TIMEFRAMES) {
      // 1-minute bars only exist for the recent stretch of the series.
      candles[frame] = group(frame === 'M1' ? past.slice(-BARS_KEPT) : past, TIMEFRAME_MS[frame]);
    }
    market[symbol] = { bid, direction: 1, updatedAt: now, candles };
  }
  return market;
}

function addToCandles(bars: Candle[], size: number, price: number, now: number): Candle[] {
  const t = barStart(now, size);
  const last = bars[bars.length - 1];
  // A timeframe that has not been loaded stays empty.
  if (!last) return bars;
  if (t <= last.t) {
    return [...bars.slice(0, -1), { ...last, h: Math.max(last.h, price), l: Math.min(last.l, price), c: price }];
  }
  const next = { t, o: last.c, h: Math.max(last.c, price), l: Math.min(last.c, price), c: price };
  return [...bars, next].slice(-BARS_KEPT);
}

export function setPrice(market: Market, symbol: string, price: number, now: number): Market {
  const old = market[symbol];
  const bid = Math.max(1, Math.round(price));
  const candles = {} as Record<Timeframe, Candle[]>;
  for (const frame of TIMEFRAMES) {
    candles[frame] = addToCandles(old.candles[frame], TIMEFRAME_MS[frame], bid, now);
  }
  const direction = bid === old.bid ? old.direction : bid > old.bid ? 1 : -1;
  return { ...market, [symbol]: { bid, direction, updatedAt: now, candles } };
}

/** Moves every price once. `shocks` holds one random draw per symbol, in SYMBOLS order. */
export function tickMarket(market: Market, now: number, shocks: number[], elapsedMs: number): Market {
  let next = market;
  SYMBOLS.forEach((symbol, i) => {
    const move = instrument(symbol).dailyMove * Math.sqrt(elapsedMs / DAY);
    next = setPrice(next, symbol, market[symbol].bid * Math.exp(shocks[i] * move), now);
  });
  return next;
}

export function pricesOf(market: Market): Record<string, number> {
  return Object.fromEntries(SYMBOLS.map((s) => [s, market[s].bid]));
}
