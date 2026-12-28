import { instrument, pricesOf, SYMBOLS, type Account } from '@practice-terminal/engine';
import AsyncStorage from '@react-native-async-storage/async-storage';

import type { Saved, Terminal } from './terminal';

const KEY = 'practice-terminal';

export function toSaved(state: Terminal): Saved {
  return { version: 2, prices: pricesOf(state.market), account: state.account, chart: state.chart, server: state.server };
}

/** Version 1 kept decimals. Version 2 keeps points, hundredths of a lot and cents. */
function fromVersion1(old: Omit<Saved, 'version'>): Saved {
  const hundredths = (v: number) => Math.round(v * 100);
  const points = (symbol: string | null, v: number) => (symbol ? Math.round(v * 10 ** instrument(symbol).digits) : 0);
  const level = (symbol: string, v: number | null) => (v === null ? null : points(symbol, v));

  const trade = <T extends { symbol: string | null; volume: number }>(t: T) => ({ ...t, volume: hundredths(t.volume) });
  const levels = <T extends { symbol: string; sl: number | null; tp: number | null }>(t: T) => ({
    ...t,
    sl: level(t.symbol, t.sl),
    tp: level(t.symbol, t.tp),
  });
  const priced = <T extends { symbol: string | null; price: number }>(t: T) => ({ ...t, price: points(t.symbol, t.price) });
  const position = <T extends Account['positions'][number]>(p: T) => ({
    ...levels(trade(p)),
    openPrice: points(p.symbol, p.openPrice),
  });

  const { account } = old;
  return {
    version: 2,
    chart: old.chart,
    prices: Object.fromEntries(SYMBOLS.map((s) => [s, points(s, old.prices[s])])),
    account: {
      ...account,
      startBalance: hundredths(account.startBalance),
      balance: hundredths(account.balance),
      positions: account.positions.map(position),
      orders: account.orders.map((o) => levels(priced(trade(o)))),
      closed: account.closed.map((c) => ({
        ...position(c),
        closePrice: points(c.symbol, c.closePrice),
        profit: hundredths(c.profit),
      })),
      orderRecords: account.orderRecords.map((o) => priced(trade(o))),
      deals: account.deals.map((d) => ({ ...priced(trade(d)), profit: hundredths(d.profit) })),
    },
  };
}

/** Returns null for anything that isn't a complete save, so the app starts fresh instead of crashing. */
export function parseSaved(text: string | null): Saved | null {
  if (!text) return null;
  try {
    const data = JSON.parse(text) as (Omit<Partial<Saved>, 'version'> & { version?: number }) | null;
    const account = data?.account;
    const complete =
      (data?.version === 1 || data?.version === 2) &&
      SYMBOLS.every((s) => Number(data.prices?.[s]) > 0) &&
      !!account &&
      Number.isFinite(account.balance) &&
      Number.isFinite(account.nextId) &&
      [account.positions, account.orders, account.closed, account.orderRecords, account.deals, account.journal].every(
        Array.isArray,
      );
    if (!complete) return null;
    return data.version === 1 ? fromVersion1(data as Saved) : (data as Saved);
  } catch {
    return null;
  }
}

export async function load(): Promise<Saved | null> {
  try {
    return parseSaved(await AsyncStorage.getItem(KEY));
  } catch (error) {
    console.warn('Could not read the saved practice account', error);
    return null;
  }
}

export async function save(state: Terminal): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(toSaved(state)));
  } catch (error) {
    console.warn('Could not save the practice account', error);
  }
}
