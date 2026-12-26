import { instrument, pointSize, roundPrice } from './instruments';
import { askOf, type Market } from './market';

export const LEVERAGE = 100;
/** Positions are closed, largest loss first, when equity / margin falls below this percentage. */
export const STOP_OUT_LEVEL = 50;
export const MIN_VOLUME = 0.01;
export const MAX_VOLUME = 50;
const HISTORY_KEPT = 500;
const JOURNAL_KEPT = 200;

export type Side = 'buy' | 'sell';
export const PENDING_TYPES = ['Buy Limit', 'Sell Limit', 'Buy Stop', 'Sell Stop'] as const;
export type PendingType = (typeof PENDING_TYPES)[number];
export type CloseReason = 'closed' | 'stop loss' | 'take profit' | 'stop out';

export type Position = {
  ticket: number;
  symbol: string;
  side: Side;
  volume: number;
  openPrice: number;
  openTime: number;
  sl: number | null;
  tp: number | null;
};
export type PendingOrder = {
  ticket: number;
  symbol: string;
  type: PendingType;
  volume: number;
  price: number;
  sl: number | null;
  tp: number | null;
  time: number;
};
export type ClosedPosition = Position & {
  closePrice: number;
  closeTime: number;
  profit: number;
  reason: CloseReason;
};
export type OrderRecord = {
  id: number;
  symbol: string;
  type: string;
  volume: number;
  price: number;
  time: number;
  state: 'filled' | 'canceled';
};
export type Deal = {
  id: number;
  /** Null for the opening practice deposit. */
  symbol: string | null;
  side: Side | null;
  volume: number;
  price: number;
  entry: 'in' | 'out' | 'deposit';
  profit: number;
  time: number;
};
export type JournalEntry = { id: number; time: number; text: string };

export type Account = {
  startBalance: number;
  balance: number;
  /** One counter numbers tickets, deals, order records and journal lines. */
  nextId: number;
  positions: Position[];
  orders: PendingOrder[];
  closed: ClosedPosition[];
  orderRecords: OrderRecord[];
  deals: Deal[];
  journal: JournalEntry[];
};

export type Result = { account: Account; error?: string; message?: string };

const cents = (v: number) => Math.round(v * 100) / 100;
const price = (symbol: string, v: number) => v.toFixed(instrument(symbol).digits);
const lots = (v: number) => v.toFixed(2);
export const sideOf = (type: PendingType): Side => (type.startsWith('Buy') ? 'buy' : 'sell');

export function createAccount(startBalance: number, now: number): Account {
  return {
    startBalance,
    balance: startBalance,
    nextId: 1003,
    positions: [],
    orders: [],
    closed: [],
    orderRecords: [],
    deals: [{ id: 1001, symbol: null, side: null, volume: 0, price: 0, entry: 'deposit', profit: startBalance, time: now }],
    journal: [{ id: 1002, time: now, text: `Practice account opened with ${startBalance.toFixed(2)} USD` }],
  };
}

/** Takes the next number from the account's counter. Only used on a fresh copy. */
const takeId = (draft: Account) => draft.nextId++;

function log(draft: Account, now: number, text: string) {
  draft.journal = [{ id: takeId(draft), time: now, text }, ...draft.journal].slice(0, JOURNAL_KEPT);
}
function recordOrder(draft: Account, record: Omit<OrderRecord, 'id'>) {
  draft.orderRecords = [{ id: takeId(draft), ...record }, ...draft.orderRecords].slice(0, HISTORY_KEPT);
}
function recordDeal(draft: Account, deal: Omit<Deal, 'id'>) {
  draft.deals = [{ id: takeId(draft), ...deal }, ...draft.deals].slice(0, HISTORY_KEPT);
}

/** The price a position would close at now: a buy sells at bid, a sell buys at ask. */
export function closingPrice(market: Market, symbol: string, side: Side): number {
  const { bid } = market[symbol];
  return side === 'buy' ? bid : askOf(symbol, bid);
}
export function openingPrice(market: Market, symbol: string, side: Side): number {
  return closingPrice(market, symbol, side === 'buy' ? 'sell' : 'buy');
}

/** Profit in USD. */
export function profitOf(position: Position, market: Market): number {
  const { contract, usdBase } = instrument(position.symbol);
  const now = closingPrice(market, position.symbol, position.side);
  const move = position.side === 'buy' ? now - position.openPrice : position.openPrice - now;
  const raw = move * position.volume * contract;
  return cents(usdBase ? raw / now : raw);
}

/** Margin in USD. */
export function marginFor(symbol: string, volume: number, openPrice: number): number {
  const { contract, usdBase } = instrument(symbol);
  return cents((volume * contract * (usdBase ? 1 : openPrice)) / LEVERAGE);
}

export type Summary = {
  balance: number;
  profit: number;
  equity: number;
  margin: number;
  freeMargin: number;
  /** Percent, or null with no open positions. */
  marginLevel: number | null;
};

export function summarize(account: Account, market: Market): Summary {
  const profit = cents(account.positions.reduce((sum, p) => sum + profitOf(p, market), 0));
  const margin = cents(account.positions.reduce((sum, p) => sum + marginFor(p.symbol, p.volume, p.openPrice), 0));
  const equity = cents(account.balance + profit);
  return {
    balance: account.balance,
    profit,
    equity,
    margin,
    freeMargin: cents(equity - margin),
    marginLevel: margin > 0 ? (equity / margin) * 100 : null,
  };
}

function levelsAreValid(side: Side, reference: number, sl: number | null, tp: number | null): boolean {
  const sign = side === 'buy' ? 1 : -1;
  if (sl !== null && !(sl > 0 && (reference - sl) * sign > 0)) return false;
  if (tp !== null && !(tp > 0 && (tp - reference) * sign > 0)) return false;
  return true;
}

const volumeIsValid = (v: number) => v >= MIN_VOLUME && v <= MAX_VOLUME;

const LEVELS_ERROR = 'Invalid S/L or T/P for this direction.';
const VOLUME_ERROR = `Volume must be between ${lots(MIN_VOLUME)} and ${lots(MAX_VOLUME)}.`;
const MONEY_ERROR = 'Not enough free margin for this volume.';

function openPosition(
  draft: Account,
  position: Omit<Position, 'ticket' | 'openTime'>,
  orderType: string,
  now: number,
) {
  const { symbol, side, volume, openPrice } = position;
  const ticket = takeId(draft);
  draft.positions = [...draft.positions, { ...position, ticket, openTime: now }];
  recordOrder(draft, { symbol, type: orderType, volume, price: openPrice, time: now, state: 'filled' });
  recordDeal(draft, { symbol, side, volume, price: openPrice, entry: 'in', profit: 0, time: now });
  log(draft, now, `#${ticket} ${side} ${lots(volume)} ${symbol} opened at ${price(symbol, openPrice)}`);
}

export type MarketRequest = {
  symbol: string;
  side: Side;
  volume: number;
  sl: number | null;
  tp: number | null;
  /** The price the person saw, and how many points it may have moved since. */
  seenPrice?: number;
  deviation?: number;
};

export function openAtMarket(account: Account, market: Market, request: MarketRequest, now: number): Result {
  const { symbol, side, volume, sl, tp, seenPrice, deviation } = request;
  if (!volumeIsValid(volume)) return { account, error: VOLUME_ERROR };
  const openPrice = openingPrice(market, symbol, side);
  if (seenPrice !== undefined && deviation !== undefined) {
    const moved = Math.round(Math.abs(openPrice - seenPrice) / pointSize(symbol));
    if (moved > deviation) return { account, error: 'The price moved further than your deviation. Try again.' };
  }
  if (!levelsAreValid(side, closingPrice(market, symbol, side), sl, tp)) return { account, error: LEVELS_ERROR };
  if (marginFor(symbol, volume, openPrice) > summarize(account, market).freeMargin) {
    return { account, error: MONEY_ERROR };
  }
  const draft = { ...account };
  openPosition(draft, { symbol, side, volume, openPrice, sl, tp }, side, now);
  return { account: draft, message: `${side} ${lots(volume)} ${symbol} at ${price(symbol, openPrice)}` };
}

export type PendingRequest = Omit<PendingOrder, 'ticket' | 'time'>;

export function placePending(account: Account, market: Market, request: PendingRequest, now: number): Result {
  const { symbol, type, volume } = request;
  if (!volumeIsValid(volume)) return { account, error: VOLUME_ERROR };
  const at = roundPrice(symbol, request.price);
  const { bid } = market[symbol];
  const ask = askOf(symbol, bid);
  const priceIsValid =
    at > 0 && { 'Buy Limit': at < ask, 'Sell Limit': at > bid, 'Buy Stop': at > ask, 'Sell Stop': at < bid }[type];
  if (!priceIsValid) return { account, error: `Set a valid price for a ${type} order.` };
  if (!levelsAreValid(sideOf(type), at, request.sl, request.tp)) return { account, error: LEVELS_ERROR };
  const draft = { ...account };
  const ticket = takeId(draft);
  draft.orders = [...draft.orders, { ...request, price: at, ticket, time: now }];
  log(draft, now, `#${ticket} ${type} ${lots(volume)} ${symbol} placed at ${price(symbol, at)}`);
  return { account: draft, message: 'Order placed' };
}

function removeOrder(draft: Account, order: PendingOrder, now: number, why: string) {
  draft.orders = draft.orders.filter((o) => o.ticket !== order.ticket);
  const { symbol, type, volume } = order;
  recordOrder(draft, { symbol, type, volume, price: order.price, time: now, state: 'canceled' });
  log(draft, now, `#${order.ticket} ${type} ${symbol} canceled${why}`);
}

export function cancelPending(account: Account, ticket: number, now: number): Result {
  const order = account.orders.find((o) => o.ticket === ticket);
  if (!order) return { account, error: 'That order is no longer waiting.' };
  const draft = { ...account };
  removeOrder(draft, order, now, '');
  return { account: draft, message: 'Order deleted' };
}

function settle(draft: Account, position: Position, market: Market, now: number, reason: CloseReason): number {
  const { symbol, side, volume, ticket } = position;
  const closePrice = closingPrice(market, symbol, side);
  const profit = profitOf(position, market);
  const closingSide: Side = side === 'buy' ? 'sell' : 'buy';
  draft.positions = draft.positions.filter((p) => p.ticket !== ticket);
  draft.balance = cents(draft.balance + profit);
  draft.closed = [{ ...position, closePrice, closeTime: now, profit, reason }, ...draft.closed].slice(0, HISTORY_KEPT);
  recordOrder(draft, { symbol, type: closingSide, volume, price: closePrice, time: now, state: 'filled' });
  recordDeal(draft, { symbol, side: closingSide, volume, price: closePrice, entry: 'out', profit, time: now });
  const why = reason === 'closed' ? '' : ` by ${reason}`;
  log(draft, now, `#${ticket} ${symbol} closed${why} at ${price(symbol, closePrice)}, ${profit.toFixed(2)} USD`);
  return profit;
}

export function closePosition(account: Account, market: Market, ticket: number, now: number): Result {
  const position = account.positions.find((p) => p.ticket === ticket);
  if (!position) return { account, error: 'That position is already closed.' };
  const draft = { ...account };
  const profit = settle(draft, position, market, now, 'closed');
  return { account: draft, message: `Closed ${position.symbol} ${profit.toFixed(2)} USD` };
}

function isTriggered(order: PendingOrder, market: Market): boolean {
  const { bid } = market[order.symbol];
  const ask = askOf(order.symbol, bid);
  switch (order.type) {
    case 'Buy Limit':
      return ask <= order.price;
    case 'Sell Limit':
      return bid >= order.price;
    case 'Buy Stop':
      return ask >= order.price;
    case 'Sell Stop':
      return bid <= order.price;
  }
}

function hitLevel(position: Position, market: Market): CloseReason | null {
  const now = closingPrice(market, position.symbol, position.side);
  const sign = position.side === 'buy' ? 1 : -1;
  if (position.sl !== null && (now - position.sl) * sign <= 0) return 'stop loss';
  if (position.tp !== null && (now - position.tp) * sign >= 0) return 'take profit';
  return null;
}

/**
 * Runs after every price change: closes positions at their stop loss or take
 * profit, fills pending orders, then applies the stop out. Returns the same
 * object when nothing happened.
 */
export function applyPrices(account: Account, market: Market, now: number): Account {
  const draft = { ...account };
  for (const position of account.positions) {
    const reason = hitLevel(position, market);
    if (reason) settle(draft, position, market, now, reason);
  }
  for (const order of account.orders) {
    if (!isTriggered(order, market)) continue;
    const { symbol, type, volume, sl, tp } = order;
    const side = sideOf(type);
    const openPrice = openingPrice(market, symbol, side);
    if (marginFor(symbol, volume, openPrice) > summarize(draft, market).freeMargin) {
      removeOrder(draft, order, now, ': not enough free margin');
      continue;
    }
    draft.orders = draft.orders.filter((o) => o.ticket !== order.ticket);
    openPosition(draft, { symbol, side, volume, openPrice, sl, tp }, type, now);
  }
  for (;;) {
    const { marginLevel } = summarize(draft, market);
    if (marginLevel === null || marginLevel >= STOP_OUT_LEVEL) break;
    const worst = draft.positions.reduce((a, b) => (profitOf(b, market) < profitOf(a, market) ? b : a));
    settle(draft, worst, market, now, 'stop out');
  }
  return draft.nextId === account.nextId ? account : draft;
}
