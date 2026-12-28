import { formatMoney, parsePrice, splitPrice } from '../src/format';
import { movingAverage, rsi } from '../src/indicators';

test('money', () => {
  expect(formatMoney(123456789)).toBe('1 234 567.89');
  expect(formatMoney(-2760)).toBe('−27.60');
  expect(formatMoney(0)).toBe('0.00');
});

test('prices split for the quote list', () => {
  expect(splitPrice('EURUSD', 108452)).toEqual(['1.08', '45', '2']);
  expect(splitPrice('USDJPY', 151284)).toEqual(['151.', '28', '4']);
  expect(splitPrice('XAUUSD', 234510)).toEqual(['2345.', '10', '']);
});

test('typed prices', () => {
  expect(parsePrice('EURUSD', ' 1,085 ')).toBe(108500);
  // 1.10012 * 100000 is not a whole number in floating point.
  expect(parsePrice('EURUSD', '1.10012')).toBe(110012);
  expect(parsePrice('EURUSD', '')).toBeNull();
  expect(parsePrice('EURUSD', '1.2.3')).toBeNaN();
});

test('indicators', () => {
  expect(movingAverage([1, 2, 3, 4], 2)).toEqual([null, 1.5, 2.5, 3.5]);
  expect(rsi([1, 2, 3, 2], 3)).toEqual([null, null, null, (100 * 2) / 3]);
  expect(rsi([1, 1, 1], 2)[2]).toBe(50);
});
