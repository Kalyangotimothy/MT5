import {
  BARS_KEPT,
  barStart,
  type Candle,
  createMarket,
  type Market,
  type Random,
  SYMBOLS,
  type Timeframe,
  TIMEFRAME_MS,
  TIMEFRAMES,
} from '@practice-terminal/engine';

import type { Database } from './database';

const DAY = 86_400_000;
const M1_KEPT = 30 * DAY;
const OTHERS_KEPT = 365 * DAY;

/** A schema of its own, because some hosts publish everything in `public`. */
const TABLES = [
  'create schema if not exists practice',
  `create table if not exists practice.prices (
    symbol text primary key,
    bid bigint not null check (bid > 0),
    updated_at bigint not null
  )`,
  `create table if not exists practice.candles (
    symbol text not null,
    timeframe text not null,
    t bigint not null,
    o bigint not null,
    h bigint not null,
    l bigint not null,
    c bigint not null,
    primary key (symbol, timeframe, t)
  )`,
];

export async function createTables(db: Database): Promise<void> {
  for (const table of TABLES) await db.write(table);
}

/** Saves every price, and the candles that changed after `since`, in one step: all of it is kept or none. */
export async function saveMarket(db: Database, market: Market, since: number): Promise<void> {
  const prices = SYMBOLS.map((symbol) => ({ symbol, bid: market[symbol].bid, updated_at: market[symbol].updatedAt }));
  const candles = SYMBOLS.flatMap((symbol) =>
    TIMEFRAMES.flatMap((timeframe) =>
      market[symbol].candles[timeframe]
        .filter((bar) => bar.t >= barStart(since, TIMEFRAME_MS[timeframe]))
        .map((bar) => ({ symbol, timeframe, ...bar })),
    ),
  );
  await db.write(
    `with saved as (
      insert into practice.prices
      select * from jsonb_to_recordset($1::jsonb) as p(symbol text, bid bigint, updated_at bigint)
      on conflict (symbol) do update set bid = excluded.bid, updated_at = excluded.updated_at
    )
    insert into practice.candles
    select * from jsonb_to_recordset($2::jsonb)
      as c(symbol text, timeframe text, t bigint, o bigint, h bigint, l bigint, c bigint)
    on conflict (symbol, timeframe, t) do update
      set o = excluded.o, h = excluded.h, l = excluded.l, c = excluded.c`,
    [JSON.stringify(prices), JSON.stringify(candles)],
  );
}

/** Carries on from the saved market. A symbol that was never saved gets an invented past, once. */
export async function loadMarket(db: Database, now: number, random: Random): Promise<Market> {
  const prices = await db.write('select symbol, bid, updated_at from practice.prices');
  const candles = await db.write(
    `select c.* from unnest($1::text[]) as s(symbol)
    cross join unnest($2::text[]) as f(timeframe)
    cross join lateral (
      select * from practice.candles
      where symbol = s.symbol and timeframe = f.timeframe
      order by t desc limit $3
    ) c
    order by c.t`,
    [SYMBOLS, TIMEFRAMES, BARS_KEPT],
  );
  const market = createMarket(now, random);
  const missing = SYMBOLS.length > prices.rows.length;
  for (const { symbol, bid, updated_at } of prices.rows) {
    if (!market[symbol]) continue;
    const saved = Object.fromEntries(TIMEFRAMES.map((f) => [f, [] as Candle[]])) as Record<Timeframe, Candle[]>;
    market[symbol] = { bid, direction: 1, updatedAt: updated_at, candles: saved };
  }
  const known = new Set(prices.rows.map((p) => p.symbol));
  for (const { symbol, timeframe, t, o, h, l, c } of candles.rows) {
    if (known.has(symbol)) market[symbol].candles[timeframe as Timeframe].push({ t, o, h, l, c });
  }
  if (missing) await saveMarket(db, market, 0);
  return market;
}

/** Up to `limit` candles that start before `before`, oldest first. */
export async function readCandles(
  db: Database,
  symbol: string,
  timeframe: Timeframe,
  before: number,
  limit: number,
): Promise<Candle[]> {
  const { rows } = await db.read(
    `select t, o, h, l, c from practice.candles
    where symbol = $1 and timeframe = $2 and t < $3
    order by t desc limit $4`,
    [symbol, timeframe, before, limit],
  );
  return rows.reverse();
}

export async function deleteOldCandles(db: Database, now: number): Promise<void> {
  await db.write(
    `delete from practice.candles where t < case when timeframe = 'M1' then $1::bigint else $2::bigint end`,
    [now - M1_KEPT, now - OTHERS_KEPT],
  );
}
