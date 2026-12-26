import {
  applyPrices,
  cancelPending,
  closePosition,
  createAccount,
  openAtMarket,
  placePending,
  profitOf,
  summarize,
  type Account,
  type MarketRequest,
  type PendingRequest,
} from '../src/engine/account';
import { createMarket, setPrice, type Market } from '../src/engine/market';

const NOW = Date.UTC(2026, 0, 15, 12);
let market: Market;
let account: Account;

beforeEach(() => {
  market = createMarket(NOW, () => 0.5, { EURUSD: 1.1, USDJPY: 150 });
  account = createAccount(10000, NOW);
});

const at = (price: number, symbol = 'EURUSD') => setPrice(market, symbol, price, NOW);
const open = (request: Partial<MarketRequest> = {}) =>
  openAtMarket(account, market, { symbol: 'EURUSD', side: 'buy', volume: 0.1, sl: null, tp: null, ...request }, NOW);
const place = (request: Partial<PendingRequest>) =>
  placePending(account, market, { symbol: 'EURUSD', type: 'Buy Limit', volume: 0.1, price: 1.09, sl: null, tp: null, ...request }, NOW);

test('a buy opens at the ask and starts with the spread as a loss', () => {
  const { account: next } = open();
  expect(next.positions[0].openPrice).toBe(1.10012);
  expect(summarize(next, market)).toMatchObject({ profit: -1.2, equity: 9998.8, margin: 110.01, freeMargin: 9888.79 });
  expect(account.positions).toHaveLength(0);
});

test('a sell opens at the bid and closes at the ask', () => {
  const opened = open({ side: 'sell' }).account;
  const { account: closed } = closePosition(opened, at(1.09), opened.positions[0].ticket, NOW);
  expect(closed.closed[0]).toMatchObject({ openPrice: 1.1, closePrice: 1.09012, profit: 98.8, reason: 'closed' });
  expect(closed.balance).toBe(10098.8);
  expect(closed.positions).toHaveLength(0);
  expect(closed.deals.map((d) => d.entry)).toEqual(['out', 'in', 'deposit']);
});

test('profit on a USD-based pair is converted to USD', () => {
  const [position] = open({ symbol: 'USDJPY' }).account.positions;
  // 0.1 lots, 0.986 yen: 9860 yen at 151.
  expect(profitOf(position, at(151, 'USDJPY'))).toBe(65.3);
});

test('stop loss and take profit close the position', () => {
  const opened = open({ sl: 1.09, tp: 1.12 }).account;
  expect(applyPrices(opened, at(1.0901), NOW)).toBe(opened);
  expect(applyPrices(opened, at(1.0899), NOW).closed[0]).toMatchObject({ reason: 'stop loss', closePrice: 1.0899 });
  expect(applyPrices(opened, at(1.121), NOW).closed[0]).toMatchObject({ reason: 'take profit', closePrice: 1.121 });
});

test('levels on the wrong side are refused', () => {
  expect(open({ sl: 1.11 }).error).toBeDefined();
  expect(open({ tp: 1.09 }).error).toBeDefined();
  expect(open({ side: 'sell', sl: 1.09 }).error).toBeDefined();
  expect(open({ side: 'sell', sl: 1.11, tp: 1.09 }).error).toBeUndefined();
});

test('an order is refused without enough free margin, or outside the volume limits', () => {
  expect(open({ volume: 10 }).error).toMatch(/free margin/);
  expect(open({ volume: 10 }).account).toBe(account);
  expect(open({ volume: 0 }).error).toMatch(/Volume/);
});

test('an order is refused when the price moved past the deviation', () => {
  expect(open({ seenPrice: 1.10002, deviation: 9 }).error).toMatch(/deviation/);
  expect(open({ seenPrice: 1.10002, deviation: 10 }).error).toBeUndefined();
});

test.each([
  ['Buy Limit', 1.09, 1.0898, 'buy'],
  ['Sell Limit', 1.11, 1.1101, 'sell'],
  ['Buy Stop', 1.11, 1.1101, 'buy'],
  ['Sell Stop', 1.09, 1.0899, 'sell'],
] as const)('a %s waits for its price, then opens a position', (type, price, reached, side) => {
  const { account: placed, error } = place({ type, price });
  expect(error).toBeUndefined();
  expect(applyPrices(placed, market, NOW)).toBe(placed);
  const filled = applyPrices(placed, at(reached), NOW);
  expect(filled.orders).toHaveLength(0);
  expect(filled.positions[0]).toMatchObject({ side, volume: 0.1 });
});

test('pending prices on the wrong side of the market are refused', () => {
  expect(place({ type: 'Buy Limit', price: 1.2 }).error).toBeDefined();
  expect(place({ type: 'Sell Limit', price: 1.0 }).error).toBeDefined();
  expect(place({ type: 'Buy Stop', price: 1.0 }).error).toBeDefined();
  expect(place({ type: 'Sell Stop', price: 1.2 }).error).toBeDefined();
  expect(place({ price: NaN }).error).toBeDefined();
});

test('a pending order can be deleted, and is canceled when margin runs short', () => {
  const placed = place({}).account;
  const deleted = cancelPending(placed, placed.orders[0].ticket, NOW).account;
  expect(deleted.orders).toHaveLength(0);
  expect(deleted.orderRecords[0].state).toBe('canceled');

  const large = place({ volume: 20 }).account;
  const tried = applyPrices(large, at(1.08), NOW);
  expect(tried.positions).toHaveLength(0);
  expect(tried.orderRecords[0].state).toBe('canceled');
});

test('the stop out closes the largest loss first and stops once margin is safe', () => {
  let state = openAtMarket(account, market, { symbol: 'EURUSD', side: 'buy', volume: 8, sl: null, tp: null }, NOW).account;
  state = openAtMarket(state, market, { symbol: 'EURUSD', side: 'buy', volume: 0.5, sl: null, tp: null }, NOW).account;
  const after = applyPrices(state, at(1.093), NOW);
  expect(after.closed).toHaveLength(1);
  expect(after.closed[0]).toMatchObject({ volume: 8, reason: 'stop out' });
  expect(after.positions[0].volume).toBe(0.5);
});
