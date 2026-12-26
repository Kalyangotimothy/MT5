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

test('a damaged save is ignored', () => {
  expect(parseSaved('not json')).toBeNull();
  expect(parseSaved('null')).toBeNull();
  expect(parseSaved('{"version":1,"account":{}}')).toBeNull();
});
