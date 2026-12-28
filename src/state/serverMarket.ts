import {
  type Candle,
  type CandlesReply,
  type Market,
  type PricesMessage,
  setPrice,
  SYMBOLS,
  type SymbolsMessage,
  type Timeframe,
  TIMEFRAMES,
} from '@practice-terminal/engine';
import { useEffect, useReducer } from 'react';
import { AppState } from 'react-native';

/** The server sends prices every second, so this long without any means the connection is gone. */
const SILENCE_MS = 6000;
const LONGEST_WAIT_MS = 15_000;
const RELOAD_MS = 3000;

export type ServerMarket = {
  status: 'connecting' | 'live' | 'offline';
  /** The last prices received, kept while offline. A timeframe is empty until its chart is opened. */
  market: Market | null;
  /** When those prices were made, by the server's clock. */
  updatedAt: number;
  /** Goes up with every new connection. Candles from an earlier one can have gaps. */
  connection: number;
};

export const NOT_CONNECTED: ServerMarket = { status: 'connecting', market: null, updatedAt: 0, connection: 0 };

type Event =
  | { type: 'restart' }
  | { type: 'lost' }
  | SymbolsMessage
  | PricesMessage
  | { type: 'candles'; connection: number; reply: CandlesReply };

export function reduceServer(state: ServerMarket, event: Event): ServerMarket {
  switch (event.type) {
    case 'restart':
      return NOT_CONNECTED;
    case 'lost':
      return { ...state, status: 'offline' };
    case 'symbols': {
      const market: Market = {};
      for (const { symbol, bid, updatedAt, day } of event.symbols) {
        const candles = Object.fromEntries(TIMEFRAMES.map((f) => [f, [] as Candle[]])) as Record<Timeframe, Candle[]>;
        candles.D1 = [day];
        market[symbol] = { bid, direction: state.market?.[symbol]?.direction ?? 1, updatedAt, candles };
      }
      const updatedAt = Math.max(...event.symbols.map((s) => s.updatedAt));
      return { status: 'live', market, updatedAt, connection: state.connection + 1 };
    }
    case 'prices': {
      if (!state.market) return state;
      let { market } = state;
      for (const symbol of SYMBOLS) market = setPrice(market, symbol, event.bids[symbol], event.time);
      return { ...state, status: 'live', market, updatedAt: event.time };
    }
    case 'candles': {
      const { symbol, timeframe, candles } = event.reply;
      if (!state.market || event.connection !== state.connection) return state;
      const old = state.market[symbol];
      return {
        ...state,
        market: { ...state.market, [symbol]: { ...old, candles: { ...old.candles, [timeframe]: candles } } },
      };
    }
  }
}

/** Reads a message, or returns null when it is not from a practice price server. */
export function parseMessage(text: unknown): SymbolsMessage | PricesMessage | null {
  try {
    const data = JSON.parse(String(text));
    if (data?.practice !== true) return null;
    if (data.type === 'prices') {
      return Number.isFinite(data.time) && SYMBOLS.every((s) => data.bids?.[s] > 0) ? data : null;
    }
    if (data.type !== 'symbols' || !Array.isArray(data.symbols)) return null;
    const complete = SYMBOLS.every((symbol) =>
      data.symbols.some(
        (s: Partial<SymbolsMessage['symbols'][number]> | null) =>
          s?.symbol === symbol && Number(s.bid) > 0 && Number.isFinite(s.updatedAt) && Number(s.day?.o) > 0,
      ),
    );
    return complete ? data : null;
  } catch {
    return null;
  }
}

/** Turns what was typed into an address, or null when it can't be one. */
export function serverAddress(typed: string): string | null {
  const text = typed.trim().replace(/\/+$/, '');
  const full = /^https?:\/\//i.test(text) ? text : `http://${text}`;
  return /^https?:\/\/[a-z0-9.-]+(:\d{1,5})?$/i.test(full) ? full : null;
}

/** Follows the market of a price server, and loads the candles for the chart in view. Null turns it off. */
export function useServerMarket(address: string | null, symbol: string, timeframe: Timeframe): ServerMarket {
  const [state, dispatch] = useReducer(reduceServer, NOT_CONNECTED);

  useEffect(() => {
    dispatch({ type: 'restart' });
    if (!address) return;
    let socket: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;

    const disconnect = () => {
      clearTimeout(timer);
      const old = socket;
      socket = null;
      old?.close();
    };
    const lost = () => {
      disconnect();
      dispatch({ type: 'lost' });
      timer = setTimeout(connect, Math.min(LONGEST_WAIT_MS, 1000 * 2 ** failures) + Math.random() * 1000);
      failures++;
    };
    const expectMessage = () => {
      clearTimeout(timer);
      timer = setTimeout(lost, SILENCE_MS);
    };
    function connect() {
      disconnect();
      const current = new WebSocket(`${address!.replace(/^http/i, 'ws')}/v1/live`);
      socket = current;
      expectMessage();
      current.onmessage = ({ data }) => {
        if (socket !== current) return;
        const message = parseMessage(data);
        if (!message) return lost();
        failures = 0;
        expectMessage();
        dispatch(message);
      };
      current.onclose = () => {
        if (socket === current) lost();
      };
    }

    connect();
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'active') {
        if (!socket) connect();
      } else if (status === 'background') {
        disconnect();
        dispatch({ type: 'lost' });
      }
    });
    return () => {
      subscription.remove();
      disconnect();
    };
  }, [address]);

  const { connection } = state;
  useEffect(() => {
    if (!address || !connection) return;
    const abort = new AbortController();
    let retry: ReturnType<typeof setTimeout> | undefined;
    const loadCandles = async () => {
      try {
        const response = await fetch(`${address}/v1/candles?symbol=${symbol}&timeframe=${timeframe}`, { signal: abort.signal });
        const reply: CandlesReply = await response.json();
        if (reply.practice !== true || !reply.candles.length) throw new Error('No candles in the reply');
        if (!abort.signal.aborted) dispatch({ type: 'candles', connection, reply });
      } catch {
        if (!abort.signal.aborted) retry = setTimeout(loadCandles, RELOAD_MS);
      }
    };
    void loadCandles();
    return () => {
      abort.abort();
      clearTimeout(retry);
    };
  }, [address, connection, symbol, timeframe]);

  return state;
}
