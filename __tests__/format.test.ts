import { formatMoney, parsePrice, splitPrice } from '../src/engine/format';
import { movingAverage, rsi } from '../src/engine/indicators';

test('money', () => {
  expect(formatMoney(1234567.891)).toBe('1 234 567.89');
  expect(formatMoney(-27.6)).toBe('−27.60');
  expect(formatMoney(-0.001)).toBe('0.00');
});

test('prices split for the quote list', () => {
  expect(splitPrice('EURUSD', 1.08452)).toEqual(['1.08', '45', '2']);
  expect(splitPrice('USDJPY', 151.284)).toEqual(['151.', '28', '4']);
  expect(splitPrice('XAUUSD', 2345.1)).toEqual(['2345.', '10', '']);
});

test('typed prices', () => {
  expect(parsePrice(' 1,085 ')).toBe(1.085);
  expect(parsePrice('')).toBeNull();
  expect(parsePrice('1.2.3')).toBeNaN();
});

test('indicators', () => {
  expect(movingAverage([1, 2, 3, 4], 2)).toEqual([null, 1.5, 2.5, 3.5]);
  expect(rsi([1, 2, 3, 2], 3)).toEqual([null, null, null, (100 * 2) / 3]);
  expect(rsi([1, 1, 1], 2)[2]).toBe(50);
});
