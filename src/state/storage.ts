import AsyncStorage from '@react-native-async-storage/async-storage';

import { SYMBOLS } from '../engine/instruments';
import { pricesOf } from '../engine/market';
import type { Saved, Terminal } from './terminal';

const KEY = 'practice-terminal';

export function toSaved(state: Terminal): Saved {
  return { version: 1, prices: pricesOf(state.market), account: state.account, chart: state.chart };
}

/** Returns null for anything that isn't a complete save, so the app starts fresh instead of crashing. */
export function parseSaved(text: string | null): Saved | null {
  if (!text) return null;
  try {
    const data = JSON.parse(text) as Partial<Saved> | null;
    const account = data?.account;
    const complete =
      data?.version === 1 &&
      SYMBOLS.every((s) => Number(data.prices?.[s]) > 0) &&
      !!account &&
      Number.isFinite(account.balance) &&
      Number.isFinite(account.nextId) &&
      [account.positions, account.orders, account.closed, account.orderRecords, account.deals, account.journal].every(
        Array.isArray,
      );
    return complete ? (data as Saved) : null;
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
