import {
  BARS_KEPT,
  type CandlesReply,
  instrument,
  type Market,
  type PricesMessage,
  pricesOf,
  SYMBOLS,
  type SymbolsMessage,
  type Timeframe,
  TIMEFRAMES,
} from '@practice-terminal/engine';
import { createServer, type Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';

import type { Database } from './database';
import type { Feed } from './feed';
import { readCandles } from './store';

const PING_MS = 30_000;
/** A phone this far behind is cut off. It reconnects and starts from the current prices. */
const MAX_WAITING_BYTES = 64 * 1024;

export function symbolsMessage(market: Market): SymbolsMessage {
  return {
    type: 'symbols',
    practice: true,
    symbols: SYMBOLS.map((symbol) => {
      const { name, digits, spread } = instrument(symbol);
      const { bid, updatedAt, candles } = market[symbol];
      return { symbol, name, digits, spread, bid, updatedAt, day: candles.D1[candles.D1.length - 1] };
    }),
  };
}

class BadRequest extends Error {}

async function candles(feed: Feed, db: Database, query: URLSearchParams): Promise<CandlesReply> {
  const symbol = query.get('symbol') ?? '';
  const timeframe = query.get('timeframe') as Timeframe;
  const limit = Number(query.get('limit') ?? BARS_KEPT);
  const before = query.get('before');
  if (!SYMBOLS.includes(symbol)) throw new BadRequest(`symbol must be one of ${SYMBOLS.join(', ')}`);
  if (!TIMEFRAMES.includes(timeframe)) throw new BadRequest(`timeframe must be one of ${TIMEFRAMES.join(', ')}`);
  if (!Number.isInteger(limit) || limit < 1 || limit > BARS_KEPT) {
    throw new BadRequest(`limit must be a whole number from 1 to ${BARS_KEPT}`);
  }
  if (before !== null && !/^\d{1,15}$/.test(before)) throw new BadRequest('before must be a time in milliseconds');
  const bars =
    before === null
      ? feed.market[symbol].candles[timeframe].slice(-limit)
      : await readCandles(db, symbol, timeframe, Number(before), limit);
  return { practice: true, symbol, timeframe, candles: bars };
}

/** The read-only API. It answers "starting" until `start` is given a running feed. */
export function createApi(): { server: Server; start: (feed: Feed, db: Database) => void; close: () => Promise<void> } {
  let running: { feed: Feed; db: Database } | null = null;

  const answer = async (method: string, url: URL): Promise<[number, object]> => {
    if (method !== 'GET') return [405, { error: 'This server is read-only' }];
    if (url.pathname === '/health') return [200, { status: running ? 'running' : 'starting' }];
    if (!running) return [503, { error: 'The market is starting' }];
    if (url.pathname === '/v1/symbols') return [200, symbolsMessage(running.feed.market)];
    if (url.pathname === '/v1/candles') return [200, await candles(running.feed, running.db, url.searchParams)];
    return [404, { error: 'Not found' }];
  };

  const server = createServer(async (request, response) => {
    let reply: [number, object];
    try {
      reply = await answer(request.method ?? '', new URL(`http://server${request.url}`));
    } catch (error) {
      if (error instanceof BadRequest) reply = [400, { error: error.message }];
      else {
        console.error('Request failed:', error);
        reply = [500, { error: 'Something went wrong' }];
      }
    }
    response.writeHead(reply[0], {
      'content-type': 'application/json',
      'cache-control': 'no-store',
      // Invented prices are public, so the web version may read them from any address.
      'access-control-allow-origin': '*',
    });
    response.end(JSON.stringify(reply[1]));
  });

  // The app only listens, so anything longer than a few bytes is refused.
  const live = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  const alive = new WeakSet<WebSocket>();
  server.on('upgrade', (request, socket, head) => {
    socket.on('error', () => socket.destroy());
    if (!running || request.url !== '/v1/live') {
      socket.end(`HTTP/1.1 ${running ? '404 Not Found' : '503 Service Unavailable'}\r\nconnection: close\r\n\r\n`);
      return;
    }
    live.handleUpgrade(request, socket, head, (client) => {
      alive.add(client);
      client.on('pong', () => alive.add(client));
      client.on('error', () => client.terminate());
      if (running) client.send(JSON.stringify(symbolsMessage(running.feed.market)));
    });
  });
  const pings = setInterval(() => {
    for (const client of live.clients) {
      if (!alive.has(client)) client.terminate();
      else {
        alive.delete(client);
        client.ping();
      }
    }
  }, PING_MS);

  return {
    server,
    start: (feed, db) => {
      running = { feed, db };
      feed.onTick = (market, time) => {
        const message: PricesMessage = { type: 'prices', practice: true, time, bids: pricesOf(market) };
        const text = JSON.stringify(message);
        for (const client of live.clients) {
          if (client.bufferedAmount > MAX_WAITING_BYTES) client.terminate();
          else if (client.readyState === WebSocket.OPEN) client.send(text);
        }
      };
    },
    close: async () => {
      clearInterval(pings);
      for (const client of live.clients) client.terminate();
      server.closeAllConnections();
      if (server.listening) await new Promise((done) => server.close(done));
    },
  };
}
