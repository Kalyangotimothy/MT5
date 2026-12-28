import { createMarket, instrument, pricesOf, SYMBOLS, type Timeframe } from '@practice-terminal/engine';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import App from '../App';
import { parseMessage, serverAddress } from '../src/state/serverMarket';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

const NOW = Date.UTC(2026, 11, 28, 14, 30, 5);
const market = createMarket(NOW, () => 0.5, { ...pricesOf(createMarket(NOW, () => 0.5)), EURUSD: 123456 });
const symbols = {
  type: 'symbols',
  practice: true,
  symbols: SYMBOLS.map((symbol) => {
    const { name, digits, spread } = instrument(symbol);
    return { symbol, name, digits, spread, bid: market[symbol].bid, updatedAt: NOW, day: market[symbol].candles.D1.at(-1) };
  }),
};

class FakeSocket {
  static all: FakeSocket[] = [];
  onmessage: (event: { data: string }) => void = () => {};
  onclose: () => void = () => {};
  closed = false;
  constructor(public url: string) {
    FakeSocket.all.push(this);
  }
  close() {
    this.closed = true;
  }
}
const socket = () => FakeSocket.all[FakeSocket.all.length - 1];
const receive = (message: object) => act(async () => socket().onmessage({ data: JSON.stringify(message) }));
const wait = (ms: number) => act(async () => jest.advanceTimersByTime(ms));

const realSocket = globalThis.WebSocket;
const realFetch = globalThis.fetch;
beforeEach(async () => {
  jest.useFakeTimers();
  jest.spyOn(Math, 'random').mockReturnValue(0.5);
  await AsyncStorage.clear();
  FakeSocket.all = [];
  globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket;
  globalThis.fetch = jest.fn(async (url: string) => {
    const query = new URL(url).searchParams;
    const [symbol, timeframe] = [query.get('symbol')!, query.get('timeframe') as Timeframe];
    return { json: async () => ({ practice: true, symbol, timeframe, candles: market[symbol].candles[timeframe] }) };
  }) as unknown as typeof fetch;
});
afterEach(() => {
  globalThis.WebSocket = realSocket;
  globalThis.fetch = realFetch;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

const tab = async (name: string) => fireEvent.press(screen.getByRole('tab', { name }));
const button = (name: string | RegExp) => screen.getByRole('button', { name });

test('quotes and charts follow the server, survive a lost connection, and trading waits', async () => {
  await render(<App />);
  await screen.findByRole('button', { name: /^EURUSD, bid 1\.08452/ });
  await tab('Settings');
  await fireEvent.press(button(/^Price server/));
  await fireEvent(screen.getByLabelText('Watch server prices'), 'valueChange', true);
  expect(socket().url).toBe('ws://localhost:8090/v1/live');

  await receive(symbols);
  await tab('Quotes');
  expect(button(/^EURUSD, bid 1\.23456/)).toBeTruthy();
  await receive({ type: 'prices', practice: true, time: NOW + 1000, bids: { ...pricesOf(market), EURUSD: 123460 } });
  expect(button(/^EURUSD, bid 1\.23460/)).toBeTruthy();
  expect(screen.getByText(/invented prices, no real money/)).toBeTruthy();

  await fireEvent.press(button(/^EURUSD/));
  await fireEvent.press(button('Trade'));
  expect(screen.getByText(/Practice trading is paused/)).toBeTruthy();
  expect(screen.queryByLabelText('Stop Loss')).toBeNull();

  await tab('Chart');
  await act(async () => {});
  expect(screen.queryByText('Loading candles')).toBeNull();
  expect(screen.queryByRole('button', { name: /^Buy EURUSD/ })).toBeNull();

  // Silence counts as a lost connection. The last prices stay, marked as old, until a new one replaces them.
  const first = socket();
  await wait(6000);
  expect(first.closed).toBe(true);
  await tab('Quotes');
  expect(screen.getByText(/^Offline since/)).toBeTruthy();
  expect(button(/^EURUSD, bid 1\.23460/)).toBeTruthy();
  await wait(2000);
  expect(socket()).not.toBe(first);
  await receive(symbols);
  expect(button(/^EURUSD, bid 1\.23456/)).toBeTruthy();
  expect(screen.queryByText(/^Offline since/)).toBeNull();

  await tab('Settings');
  await fireEvent.press(button(/^Price server/));
  await fireEvent(screen.getByLabelText('Watch server prices'), 'valueChange', false);
  expect(socket().closed).toBe(true);
  await tab('Quotes');
  expect(button(/^EURUSD, bid 1\.08452/)).toBeTruthy();
});

test('only messages from a practice price server are read', () => {
  expect(parseMessage(JSON.stringify(symbols))).toEqual(symbols);
  expect(parseMessage(JSON.stringify({ ...symbols, practice: undefined }))).toBeNull();
  expect(parseMessage(JSON.stringify({ ...symbols, symbols: symbols.symbols.slice(1) }))).toBeNull();
  expect(parseMessage(JSON.stringify({ type: 'prices', practice: true, time: NOW, bids: { EURUSD: 1 } }))).toBeNull();
  expect(parseMessage('<html>')).toBeNull();
});

test('server addresses are completed or refused', () => {
  expect(serverAddress(' 192.168.1.20:8090/ ')).toBe('http://192.168.1.20:8090');
  expect(serverAddress('https://prices.example.com')).toBe('https://prices.example.com');
  expect(serverAddress('not an address')).toBeNull();
  expect(serverAddress('')).toBeNull();
});
