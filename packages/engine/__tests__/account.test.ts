import {
  applyEvent,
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
} from '../src/account';
import { createMarket, setPrice, type Market } from '../src/market';

const NOW = Date.UTC(2026, 0, 15, 12);
let market: Market;
let account: Account;

beforeEach(() => {
  market = createMarket(NOW, () => 0.5, { EURUSD: 110000, USDJPY: 150000 });
  account = createAccount(10_000_00, NOW);
});

const at = (price: number, symbol = 'EURUSD') => setPrice(market, symbol, price, NOW);
const open = (request: Partial<MarketRequest> = {}) =>
  openAtMarket(account, market, { symbol: 'EURUSD', side: 'buy', volume: 10, sl: null, tp: null, ...request }, NOW);
const place = (request: Partial<PendingRequest>) =>
  placePending(account, market, { symbol: 'EURUSD', type: 'Buy Limit', volume: 10, price: 109000, sl: null, tp: null, ...request }, NOW);

/** Runs the price check, and proves on the way that its events rebuild the same account. */
const prices = (before: Account, now: Market, time: number) => {
  const { account: after, events } = applyPrices(before, now, time);
  expect(events.reduce(applyEvent, before)).toEqual(after);
  return after;
};

test('a buy opens at the ask and starts with the spread as a loss', () => {
  const { account: next } = open();
  expect(next.positions[0].openPrice).toBe(110012);
  expect(summarize(next, market)).toMatchObject({ profit: -120, equity: 999880, margin: 11001, freeMargin: 988879 });
  expect(account.positions).toHaveLength(0);
});

test('a sell opens at the bid and closes at the ask', () => {
  const opened = open({ side: 'sell' }).account;
  const { account: closed } = closePosition(opened, at(109000), opened.positions[0].ticket, NOW);
  expect(closed.closed[0]).toMatchObject({ openPrice: 110000, closePrice: 109012, profit: 9880, reason: 'closed' });
  expect(closed.balance).toBe(1009880);
  expect(closed.positions).toHaveLength(0);
  expect(closed.deals.map((d) => d.entry)).toEqual(['out', 'in', 'deposit']);
});

test('profit on a USD-based pair is converted to USD', () => {
  const [position] = open({ symbol: 'USDJPY' }).account.positions;
  // 0.1 lots, 0.986 yen: 9860 yen at 151.
  expect(profitOf(position, at(151000, 'USDJPY'))).toBe(6530);
});

test('stop loss and take profit close the position', () => {
  const opened = open({ sl: 109000, tp: 112000 }).account;
  expect(prices(opened, at(109010), NOW)).toBe(opened);
  expect(prices(opened, at(108990), NOW).closed[0]).toMatchObject({ reason: 'stop loss', closePrice: 108990 });
  expect(prices(opened, at(112100), NOW).closed[0]).toMatchObject({ reason: 'take profit', closePrice: 112100 });
});

test('levels on the wrong side are refused', () => {
  expect(open({ sl: 111000 }).error).toBeDefined();
  expect(open({ tp: 109000 }).error).toBeDefined();
  expect(open({ side: 'sell', sl: 109000 }).error).toBeDefined();
  expect(open({ side: 'sell', sl: 111000, tp: 109000 }).error).toBeUndefined();
});

test('an order is refused without enough free margin, or outside the volume limits', () => {
  expect(open({ volume: 1000 }).error).toMatch(/free margin/);
  expect(open({ volume: 1000 }).account).toBe(account);
  expect(open({ volume: 0 }).error).toMatch(/Volume/);
});

test('an order is refused when the price moved past the deviation', () => {
  expect(open({ seenPrice: 110002, deviation: 9 }).error).toMatch(/deviation/);
  expect(open({ seenPrice: 110002, deviation: 10 }).error).toBeUndefined();
});

test.each([
  ['Buy Limit', 109000, 108980, 'buy'],
  ['Sell Limit', 111000, 111010, 'sell'],
  ['Buy Stop', 111000, 111010, 'buy'],
  ['Sell Stop', 109000, 108990, 'sell'],
] as const)('a %s waits for its price, then opens a position', (type, price, reached, side) => {
  const { account: placed, error } = place({ type, price });
  expect(error).toBeUndefined();
  expect(prices(placed, market, NOW)).toBe(placed);
  const filled = prices(placed, at(reached), NOW);
  expect(filled.orders).toHaveLength(0);
  expect(filled.positions[0]).toMatchObject({ side, volume: 10 });
});

test('pending prices on the wrong side of the market are refused', () => {
  expect(place({ type: 'Buy Limit', price: 120000 }).error).toBeDefined();
  expect(place({ type: 'Sell Limit', price: 100000 }).error).toBeDefined();
  expect(place({ type: 'Buy Stop', price: 100000 }).error).toBeDefined();
  expect(place({ type: 'Sell Stop', price: 120000 }).error).toBeDefined();
  expect(place({ price: NaN }).error).toBeDefined();
});

test('a pending order can be deleted, and is canceled when margin runs short', () => {
  const placed = place({}).account;
  const deleted = cancelPending(placed, placed.orders[0].ticket, NOW).account;
  expect(deleted.orders).toHaveLength(0);
  expect(deleted.orderRecords[0].state).toBe('canceled');

  const large = place({ volume: 2000 }).account;
  const tried = prices(large, at(108000), NOW);
  expect(tried.positions).toHaveLength(0);
  expect(tried.orderRecords[0].state).toBe('canceled');
});

test('the stop out closes the largest loss first and stops once margin is safe', () => {
  let state = openAtMarket(account, market, { symbol: 'EURUSD', side: 'buy', volume: 800, sl: null, tp: null }, NOW).account;
  state = openAtMarket(state, market, { symbol: 'EURUSD', side: 'buy', volume: 50, sl: null, tp: null }, NOW).account;
  const after = prices(state, at(109300), NOW);
  expect(after.closed).toHaveLength(1);
  expect(after.closed[0]).toMatchObject({ volume: 800, reason: 'stop out' });
  expect(after.positions[0].volume).toBe(50);
});

test('each change comes back as an event that can be saved', () => {
  const opened = open({ sl: 109000 });
  expect(opened.events).toHaveLength(1);
  expect(opened.events[0]).toMatchObject({ type: 'opened', orderTicket: null, deal: { entry: 'in' } });
  expect(open({ volume: 0 }).events).toEqual([]);

  const placed = placePending(
    opened.account,
    market,
    { symbol: 'EURUSD', type: 'Buy Limit', volume: 10, price: 109500, sl: null, tp: null },
    NOW,
  );
  const [order] = placed.account.orders;
  const moved = applyPrices(placed.account, at(108900), NOW);
  expect(moved.events.map((e) => e.type)).toEqual(['closed', 'opened']);
  expect(moved.events[1]).toMatchObject({ orderTicket: order.ticket });

  const all = [...opened.events, ...placed.events, ...moved.events];
  expect(JSON.parse(JSON.stringify(all)).reduce(applyEvent, account)).toEqual(moved.account);
});

test('amounts that are not whole points or hundredths of a lot are refused', () => {
  expect(open({ volume: 10.5 }).error).toBeDefined();
  expect(open({ sl: 109000.5 }).error).toBeDefined();
  expect(place({ price: 109000.5 }).error).toBeDefined();
});

test('half a cent rounds the same way for a loss and a profit', () => {
  // Four points on 0.01 lots is 4 yen, which is 2.5 cents at 160.
  const profitFrom = (openPrice: number) =>
    profitOf(
      { ticket: 1, symbol: 'USDJPY', side: 'buy', volume: 1, openPrice, openTime: NOW, sl: null, tp: null },
      at(160000, 'USDJPY'),
    );
  expect([profitFrom(159996), profitFrom(160004)]).toEqual([3, -3]);
});
