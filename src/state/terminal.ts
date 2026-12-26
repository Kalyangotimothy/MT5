import {
  applyPrices,
  cancelPending,
  closePosition,
  createAccount,
  openAtMarket,
  placePending,
  type Account,
  type MarketRequest,
  type PendingRequest,
  type Result,
} from '../engine/account';
import { createMarket, tickMarket, type Market, type Random } from '../engine/market';

export type ChartSettings = { movingAverage: boolean; rsi: boolean; oneTap: boolean };

export type Terminal = {
  market: Market;
  account: Account;
  chart: ChartSettings;
  /** The outcome of the last action, for the screen that started it. */
  outcome: { id: number; error?: string; message?: string };
};

/** What is kept on the phone between launches. */
export type Saved = { version: 1; prices: Record<string, number>; account: Account; chart: ChartSettings };

export const START_BALANCES = [1000, 10000, 100000];
const DEFAULT_BALANCE = 10000;
const DEFAULT_CHART: ChartSettings = { movingAverage: true, rsi: true, oneTap: true };

export type Action =
  | { type: 'tick'; now: number; shocks: number[]; elapsedMs: number }
  | { type: 'open'; now: number; request: MarketRequest }
  | { type: 'place'; now: number; request: PendingRequest }
  | { type: 'close'; now: number; ticket: number }
  | { type: 'cancel'; now: number; ticket: number }
  | { type: 'reset'; now: number; balance: number }
  | { type: 'chart'; change: Partial<ChartSettings> };

export function startTerminal(saved: Saved | null, now: number, random: Random): Terminal {
  return {
    market: createMarket(now, random, saved?.prices),
    account: saved?.account ?? createAccount(DEFAULT_BALANCE, now),
    chart: { ...DEFAULT_CHART, ...saved?.chart },
    outcome: { id: 0 },
  };
}

function finish(state: Terminal, { account, error, message }: Result): Terminal {
  return { ...state, account, outcome: { id: state.outcome.id + 1, error, message } };
}

export function reduce(state: Terminal, action: Action): Terminal {
  const { account, market } = state;
  switch (action.type) {
    case 'tick': {
      const next = tickMarket(market, action.now, action.shocks, action.elapsedMs);
      return { ...state, market: next, account: applyPrices(account, next, action.now) };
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
  }
}
