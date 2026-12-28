import { BARS_KEPT, SYMBOLS, TIMEFRAME_MS, TIMEFRAMES } from '@practice-terminal/engine';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, test } from 'node:test';
import { WebSocket } from 'ws';

import { createApi } from '../src/api';
import { type Database, openLocal, openPostgres } from '../src/database';
import { Feed } from '../src/feed';
import { readCandles } from '../src/store';

const NOW = Date.UTC(2026, 11, 28, 14, 30, 5);
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const DAY = 1440 * MINUTE;

/** Set TEST_DATABASE_URL to run everything on a real PostgreSQL server. It empties the `practice` schema there. */
const url = process.env.TEST_DATABASE_URL;
const connect = () => (url ? openPostgres(url, (e) => assert.fail(e)) : openLocal());

let db: Database;
beforeEach(async () => {
  db = await connect();
  await db.write('drop schema if exists practice cascade');
});
afterEach(() => db.close());

async function ticks(feed: Feed, from: number, count: number) {
  for (let i = 1; i <= count; i++) {
    feed.tick(from + i * SECOND);
    await feed.save(from + i * SECOND);
  }
}

test('a new market gets a past in every timeframe, and it is saved', async () => {
  const feed = await Feed.open(db, NOW);
  for (const symbol of SYMBOLS) {
    for (const timeframe of TIMEFRAMES) {
      const bars = feed.market[symbol].candles[timeframe];
      assert.equal(bars.length, BARS_KEPT);
      assert.deepEqual(await readCandles(db, symbol, timeframe, NOW + DAY, BARS_KEPT), bars);
    }
  }
});

test('after a restart the market carries on from the saved prices and candles', async () => {
  const before = await Feed.open(db, NOW);
  await ticks(before, NOW, 70);

  const later = NOW + 3 * 60 * MINUTE;
  const after = await Feed.open(db, later);
  for (const symbol of SYMBOLS) {
    assert.equal(after.market[symbol].bid, before.market[symbol].bid);
    assert.deepEqual(after.market[symbol].candles, before.market[symbol].candles);
  }

  // The three hours off leave a gap in the candles, not a jump in the price.
  const last = before.market.EURUSD.bid;
  await ticks(after, later, 1);
  const minutes = after.market.EURUSD.candles.M1;
  assert.equal(minutes.at(-1)!.o, last);
  assert.ok(minutes.at(-1)!.t - minutes.at(-2)!.t > 2 * 60 * MINUTE);
  assert.ok(Math.abs(after.market.EURUSD.bid - last) < last * 0.001);
});

test('candles that closed while saving failed are saved afterwards', async (t) => {
  t.mock.method(console, 'error', () => {});
  let broken = false;
  const flaky: Database = {
    ...db,
    write: (text, values) => (broken ? Promise.reject(new Error('database is away')) : db.write(text, values)),
  };
  const feed = await Feed.open(flaky, NOW);
  await ticks(feed, NOW, 2);
  broken = true;
  await ticks(feed, NOW + 2 * SECOND, 180);
  broken = false;
  await ticks(feed, NOW + 182 * SECOND, 1);
  assert.deepEqual(await readCandles(db, 'EURUSD', 'M1', NOW + DAY, BARS_KEPT), feed.market.EURUSD.candles.M1);
});

test('old candles are deleted, 1-minute ones first', async () => {
  const feed = await Feed.open(db, NOW);
  await ticks(feed, NOW + 40 * DAY, 1);
  const { rows } = await db.read(
    `select timeframe, count(*)::int as n from practice.candles where symbol = 'EURUSD' group by timeframe`,
  );
  const kept = Object.fromEntries(rows.map((r) => [r.timeframe, r.n]));
  assert.equal(kept.M1, 1);
  assert.equal(kept.D1, BARS_KEPT + 1);
});

test('the API serves symbols, candles and live prices, and refuses anything else', async (t) => {
  const api = createApi();
  await new Promise<void>((done) => api.server.listen(0, done));
  t.after(() => api.close());
  const address = `127.0.0.1:${(api.server.address() as AddressInfo).port}`;
  const get = async (path: string, method = 'GET') => {
    const response = await fetch(`http://${address}${path}`, { method });
    return { status: response.status, body: (await response.json()) as any };
  };

  assert.deepEqual((await get('/health')).body, { status: 'starting' });
  assert.equal((await get('/v1/symbols')).status, 503);

  const feed = await Feed.open(db, NOW);
  api.start(feed, db);
  assert.deepEqual((await get('/health')).body, { status: 'running' });

  const { body } = await get('/v1/symbols');
  assert.equal(body.practice, true);
  assert.deepEqual(body.symbols.map((s: any) => s.symbol), SYMBOLS);
  assert.deepEqual(body.symbols[0].day, feed.market.EURUSD.candles.D1.at(-1));

  const newest = (await get('/v1/candles?symbol=EURUSD&timeframe=H1&limit=20')).body.candles;
  const older = (await get(`/v1/candles?symbol=EURUSD&timeframe=H1&limit=20&before=${newest[0].t}`)).body.candles;
  assert.deepEqual([...older, ...newest], feed.market.EURUSD.candles.H1.slice(-40));
  assert.equal(newest[0].t - older.at(-1).t, TIMEFRAME_MS.H1);

  for (const bad of ['symbol=constructor&timeframe=H1', 'symbol=EURUSD&timeframe=W1', 'symbol=EURUSD&timeframe=H1&limit=5000', "symbol=EURUSD&timeframe=H1&before=1'"]) {
    assert.equal((await get(`/v1/candles?${bad}`)).status, 400, bad);
  }
  assert.equal((await get('/v1/symbols', 'POST')).status, 405);
  assert.equal((await get('/v1/account')).status, 404);

  const client = new WebSocket(`ws://${address}/v1/live`);
  const messages: any[] = [];
  const received = (count: number) =>
    new Promise<void>((done) => {
      const check = () => messages.length >= count && done();
      client.on('message', check);
      check();
    });
  client.on('message', (data) => messages.push(JSON.parse(String(data))));
  await received(1);
  assert.equal(messages[0].type, 'symbols');
  await ticks(feed, NOW, 2);
  await received(3);
  assert.deepEqual(messages[2], {
    type: 'prices',
    practice: true,
    time: NOW + 2 * SECOND,
    bids: Object.fromEntries(SYMBOLS.map((s) => [s, feed.market[s].bid])),
  });
});

test('a second server waits until the first one stops', { skip: !url && 'needs TEST_DATABASE_URL' }, async () => {
  const first = await connect();
  await first.waitForLock();
  let second = false;
  const waiting = db.waitForLock().then(() => (second = true));
  await new Promise((done) => setTimeout(done, 200));
  assert.equal(second, false);
  await first.close();
  await waiting;
  assert.equal(second, true);
});
