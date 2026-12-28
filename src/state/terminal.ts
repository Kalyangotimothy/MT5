import {
  type Account,
  applyPrices,
  cancelPending,
  closePosition,
  createAccount,
  createMarket,
  type Market,
  type MarketRequest,
  openAtMarket,
  type PendingRequest,
  placePending,
  type Random,
  type Result,
  tickMarket,
} from '@practice-terminal/engine';

export type ChartSettings = { movingAverage: boolean; rsi: boolean; oneTap: boolean };

/** Where to watch prices from a practice price server, and whether to. */
export type ServerSettings = { address: string; on: boolean };

export type Terminal = {
  market: Market;
  account: Account;
  chart: ChartSettings;
  server: ServerSettings;
  /** The outcome of the last action, for the screen that started it. */
  outcome: { id: number; error?: string; message?: string };
};

/** What is kept on the phone between launches. */
export type Saved = {
  version: 2;
  prices: Record<string, number>;
  account: Account;
  chart: ChartSettings;
  /** Missing in saves from before the price server. */
  server?: ServerSettings;
};

/** In cents. */
export const START_BALANCES = [1_000_00, 10_000_00, 100_000_00];
const DEFAULT_BALANCE = 10_000_00;
const DEFAULT_CHART: ChartSettings = { movingAverage: true, rsi: true, oneTap: true };
const DEFAULT_SERVER: ServerSettings = { address: 'http://localhost:8090', on: false };

export const PAUSED = 'Practice trading is paused while you watch server prices. Turn them off in Settings to trade.';

export type Action =
  | { type: 'tick'; now: number; shocks: number[]; elapsedMs: number }
  | { type: 'open'; now: number; request: MarketRequest }
  | { type: 'place'; now: number; request: PendingRequest }
  | { type: 'close'; now: number; ticket: number }
  | { type: 'cancel'; now: number; ticket: number }
  | { type: 'reset'; now: number; balance: number }
  | { type: 'chart'; change: Partial<ChartSettings> }
  | { type: 'server'; change: Partial<ServerSettings> };

export function startTerminal(saved: Saved | null, now: number, random: Random): Terminal {
  return {
    market: createMarket(now, random, saved?.prices),
    account: saved?.account ?? createAccount(DEFAULT_BALANCE, now),
    chart: { ...DEFAULT_CHART, ...saved?.chart },
    server: { ...DEFAULT_SERVER, ...saved?.server },
    outcome: { id: 0 },
  };
}

function finish(state: Terminal, { account, error, message }: Pick<Result, 'account' | 'error' | 'message'>): Terminal {
  return { ...state, account, outcome: { id: state.outcome.id + 1, error, message } };
}

export function reduce(state: Terminal, action: Action): Terminal {
  const { account, market } = state;
  // The account lives in the phone's own market, which stands still while the server's is on screen.
  if (state.server.on) {
    if (action.type === 'tick') return state;
    if (action.type !== 'chart' && action.type !== 'server' && action.type !== 'reset') {
      return finish(state, { account, error: PAUSED });
    }
  }
  switch (action.type) {
    case 'tick': {
      const next = tickMarket(market, action.now, action.shocks, action.elapsedMs);
      return { ...state, market: next, account: applyPrices(account, next, action.now).account };
    }
    case 'open':
      return finish(state, openAtMarket(account, market, action.request, action.now));
    case 'place':
      return finish(state, placePending(account, market, action.request, action.now));
    case 'close':
      return finish(state, closePosition(account, market, action.ticket, action.now));
    case 'cancel':
      return finish(state, cancelPending(account, action.ticket, action.now));
    case 'reset':
      return finish(state, { account: createAccount(action.balance, action.now), message: 'New practice account opened' });
    case 'chart':
      return { ...state, chart: { ...state.chart, ...action.change } };
    case 'server':
      return { ...state, server: { ...state.server, ...action.change } };
  }
}
