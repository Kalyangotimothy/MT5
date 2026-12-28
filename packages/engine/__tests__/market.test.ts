import { SYMBOLS } from '../src/instruments';
import { BARS_KEPT, createMarket, setPrice, tickMarket, TIMEFRAME_MS, TIMEFRAMES } from '../src/market';

const NOW = Date.UTC(2026, 0, 15, 13, 37, 20);

/** A small repeatable random generator. */
export function seeded(seed = 1) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

test('every timeframe has a full, gapless history that ends at the current price', () => {
  const market = createMarket(NOW, seeded());
  for (const symbol of SYMBOLS) {
    for (const frame of TIMEFRAMES) {
      const bars = market[symbol].candles[frame];
      expect(bars).toHaveLength(BARS_KEPT);
      expect(bars[bars.length - 1].c).toBe(market[symbol].bid);
      bars.forEach((b, i) => {
        expect(b.h).toBeGreaterThanOrEqual(Math.max(b.o, b.c));
        expect(b.l).toBeLessThanOrEqual(Math.min(b.o, b.c));
        expect([b.o, b.h, b.l, b.c].every(Number.isInteger)).toBe(true);
        if (i > 0) expect(b.t - bars[i - 1].t).toBe(TIMEFRAME_MS[frame]);
      });
    }
  }
});

test('timeframes agree with each other', () => {
  const { candles } = createMarket(NOW, seeded(7)).EURUSD;
  const day = candles.D1[candles.D1.length - 1];
  const hours = candles.H1.filter((b) => b.t >= day.t);
  expect(Math.max(...hours.map((b) => b.h))).toBe(day.h);
  expect(Math.min(...hours.map((b) => b.l))).toBe(day.l);
  expect(hours[0].o).toBe(day.o);
});

test('saved prices carry on', () => {
  expect(createMarket(NOW, seeded(), { EURUSD: 120000 }).EURUSD.bid).toBe(120000);
});

test('a price updates the current bar and then starts the next one', () => {
  const start = createMarket(NOW, seeded());
  const same = setPrice(start, 'EURUSD', 120000, NOW + 1000);
  expect(same.EURUSD.candles.M1).toHaveLength(BARS_KEPT);
  expect(same.EURUSD.candles.M1.at(-1)).toMatchObject({ h: 120000, c: 120000 });
  expect(same.EURUSD.direction).toBe(1);

  const next = setPrice(same, 'EURUSD', 110000, NOW + 60_000);
  expect(next.EURUSD.candles.M1).toHaveLength(BARS_KEPT);
  expect(next.EURUSD.candles.M1.at(-1)).toMatchObject({ o: 120000, h: 120000, l: 110000, c: 110000 });
  expect(next.EURUSD.candles.H1.at(-1)?.t).toBe(start.EURUSD.candles.H1.at(-1)?.t);
  expect(next.EURUSD.direction).toBe(-1);
});

test('a tick moves each symbol by its own shock', () => {
  const start = createMarket(NOW, seeded());
  const shocks = SYMBOLS.map((_, i) => (i === 0 ? 50 : 0));
  const next = tickMarket(start, NOW + 1000, shocks, 1000);
  expect(next.EURUSD.bid).toBeGreaterThan(start.EURUSD.bid);
  expect(next.GBPUSD.bid).toBe(start.GBPUSD.bid);
});
