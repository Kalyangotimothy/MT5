import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import App from '../App';
import { parseSaved } from '../src/state/storage';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

beforeEach(async () => {
  jest.useFakeTimers();
  // No draw moves a price: 0.5 is the middle of the random range.
  jest.spyOn(Math, 'random').mockReturnValue(0.5);
  await AsyncStorage.clear();
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

const press = async (target: Parameters<typeof fireEvent.press>[0]) => {
  await fireEvent.press(target);
};
const tab = (name: string) => screen.getByRole('tab', { name });
const button = (name: string | RegExp) => screen.getByRole('button', { name });

test('an order goes from quotes to a position to history, always labelled practice', async () => {
  await render(<App />);
  await press(await screen.findByRole('button', { name: /^EURUSD, bid/ }));
  await press(button('Trade'));
  expect(screen.getByText(/invented prices, no real money/)).toBeTruthy();

  await fireEvent.changeText(screen.getByLabelText('Stop Loss'), '9');
  await press(button('Buy'));
  expect(screen.getByRole('alert')).toHaveTextContent('Invalid S/L or T/P for this direction.');

  await fireEvent.changeText(screen.getByLabelText('Stop Loss'), '1.08');
  await press(button('Buy'));
  await press(button(/buy 0\.10/));
  expect(screen.getByText('S/L: 1.08000')).toBeTruthy();

  await press(button('Close position'));
  expect(screen.getByText(/No open positions/)).toBeTruthy();
  await press(tab('History'));
  expect(screen.getByText('9 998.80')).toBeTruthy();

  for (const name of ['Quotes', 'Chart', 'Trade', 'History', 'Settings']) {
    await press(tab(name));
    expect(screen.getByText(/invented prices, no real money/)).toBeTruthy();
  }
});

test('the account is saved on the phone and comes back', async () => {
  const first = await render(<App />);
  await screen.findByRole('button', { name: /^EURUSD, bid/ });
  await press(tab('Chart'));
  await press(button(/^Buy EURUSD/));
  await act(async () => {});
  await first.unmount();

  await render(<App />);
  await screen.findByRole('button', { name: /^EURUSD, bid/ });
  await press(tab('Trade'));
  expect(button(/buy 0\.10/)).toBeTruthy();
});

test('an account saved by the first version of the app is converted', () => {
  const position = { ticket: 1003, symbol: 'USDJPY', side: 'buy', volume: 0.1, openPrice: 151.298, openTime: 1, sl: 150.5, tp: null };
  const saved = parseSaved(
    JSON.stringify({
      version: 1,
      prices: { EURUSD: 1.10012, GBPUSD: 1.27, USDJPY: 151.284, AUDUSD: 0.65, USDCHF: 0.88, XAUUSD: 2345.18, BTCUSD: 64218.4 },
      chart: { movingAverage: false, rsi: true, oneTap: true },
      account: {
        startBalance: 10000,
        balance: 9998.7,
        nextId: 1012,
        positions: [position],
        orders: [{ ticket: 1007, symbol: 'EURUSD', type: 'Buy Limit', volume: 0.2, price: 1.05, sl: null, tp: 1.06, time: 2 }],
        closed: [{ ...position, ticket: 1000, closePrice: 151.1, closeTime: 3, profit: -13.1, reason: 'closed' }],
        orderRecords: [{ id: 1004, symbol: 'XAUUSD', type: 'buy', volume: 0.01, price: 2345.4, time: 1, state: 'filled' }],
        deals: [
          { id: 1005, symbol: 'EURUSD', side: 'sell', volume: 0.1, price: 1.0845, entry: 'out', profit: -1.3, time: 1 },
          { id: 1001, symbol: null, side: null, volume: 0, price: 0, entry: 'deposit', profit: 10000, time: 0 },
        ],
        journal: [{ id: 1002, time: 0, text: 'Practice account opened' }],
      },
    }),
  );
  expect(saved).toMatchObject({
    version: 2,
    prices: { EURUSD: 110012, USDJPY: 151284, BTCUSD: 6421840 },
    chart: { movingAverage: false },
    account: {
      startBalance: 1000000,
      balance: 999870,
      nextId: 1012,
      positions: [{ ticket: 1003, volume: 10, openPrice: 151298, sl: 150500, tp: null }],
      orders: [{ volume: 20, price: 105000, sl: null, tp: 106000 }],
      closed: [{ closePrice: 151100, profit: -1310 }],
      orderRecords: [{ volume: 1, price: 234540 }],
      deals: [{ price: 108450, profit: -130 }, { symbol: null, price: 0, profit: 1000000 }],
      journal: [{ text: 'Practice account opened' }],
    },
  });
  expect(parseSaved(JSON.stringify(saved))).toEqual(saved);
});

test('a damaged save is ignored', () => {
  expect(parseSaved('not json')).toBeNull();
  expect(parseSaved('null')).toBeNull();
  expect(parseSaved('{"version":1,"account":{}}')).toBeNull();
});
