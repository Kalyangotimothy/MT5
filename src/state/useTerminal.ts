import { useEffect, useReducer, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { SYMBOLS } from '../engine/instruments';
import { normal } from '../engine/market';
import { load, save } from './storage';
import { reduce, startTerminal, type Action, type Saved, type Terminal } from './terminal';

const TICK_MS = 1000;
const SAVE_PRICES_MS = 10_000;

/** Loads the saved account once. Undefined while loading, null when there is none. */
export function useSaved(): Saved | null | undefined {
  const [saved, setSaved] = useState<Saved | null>();
  useEffect(() => {
    load().then(setSaved);
  }, []);
  return saved;
}

export function useTerminal(saved: Saved | null): [Terminal, (action: Action) => void] {
  const [state, dispatch] = useReducer(reduce, saved, (s) => startTerminal(s, Date.now(), Math.random));
  const latest = useRef(state);
  useEffect(() => {
    latest.current = state;
  }, [state]);

  // The market only moves while the app is open.
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    const start = () => {
      clearInterval(timer);
      timer = setInterval(() => {
        const shocks = SYMBOLS.map(() => (Math.random() < 0.3 ? 0 : normal(Math.random)));
        dispatch({ type: 'tick', now: Date.now(), shocks, elapsedMs: TICK_MS });
      }, TICK_MS);
    };
    start();
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'active') return start();
      clearInterval(timer);
      void save(latest.current);
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, []);

  // Trades and settings are saved at once, prices every few seconds.
  useEffect(() => {
    void save(latest.current);
  }, [state.account, state.chart]);
  useEffect(() => {
    const timer = setInterval(() => void save(latest.current), SAVE_PRICES_MS);
    return () => clearInterval(timer);
  }, []);

  return [state, dispatch];
}
