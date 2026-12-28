import { formatMoney, formatPrice, formatVolume } from './format';
import { instrument } from './instruments';
import { askOf, type Market } from './market';

export const LEVERAGE = 100;
/** Positions are closed, largest loss first, when equity / margin falls below this percentage. */
export const STOP_OUT_LEVEL = 50;
/** Volumes are in hundredths of a lot. */
export const MIN_VOLUME = 1;
export const MAX_VOLUME = 5000;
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
  /** The next free number. Tickets, deals, order records and journal lines share one counter. */
  nextId: number;
  positions: Position[];
  orders: PendingOrder[];
  closed: ClosedPosition[];
  orderRecords: OrderRecord[];
  deals: Deal[];
  journal: JournalEntry[];
};

export type Result = {
  account: Account;
  /** What changed, oldest first. Empty when the request was refused. */
  events: TradeEvent[];
  error?: string;
  message?: string;
};

/** Rounds halves away from zero, so a loss rounds the same way as a profit. */
const roundCents = (v: number) => (v < 0 ? -Math.round(-v) : Math.round(v));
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
    journal: [{ id: 1002, time: now, text: `Practice account opened with ${formatMoney(startBalance)} USD` }],
  };
}

/**
 * One change to an account, complete enough to save on its own. Applying an
 * account's events in order always gives the same account.
 */
export type TradeEvent = { nextId: number; journal: JournalEntry } & (
  | { type: 'placed'; order: PendingOrder }
  | { type: 'canceled'; ticket: number; record: OrderRecord }
  /** `orderTicket` is the pending order that was filled, or null for a market order. */
  | { type: 'opened'; orderTicket: number | null; position: Position; record: OrderRecord; deal: Deal }
  | { type: 'closed'; closed: ClosedPosition; balance: number; record: OrderRecord; deal: Deal }
);

const add = <T>(item: T, list: T[], kept = HISTORY_KEPT) => [item, ...list].slice(0, kept);

/** The only place an open account changes. */
export function applyEvent(account: Account, event: TradeEvent): Account {
  const next = {
    ...account,
    nextId: event.nextId,
    journal: add(event.journal, account.journal, JOURNAL_KEPT),
  };
  switch (event.type) {
    case 'placed':
      next.orders = [...account.orders, event.order];
      break;
    case 'canceled':
      next.orders = account.orders.filter((o) => o.ticket !== event.ticket);
      next.orderRecords = add(event.record, account.orderRecords);
      break;
    case 'opened':
      next.orders = account.orders.filter((o) => o.ticket !== event.orderTicket);
      next.positions = [...account.positions, event.position];
      next.orderRecords = add(event.record, account.orderRecords);
      next.deals = add(event.deal, account.deals);
      break;
    case 'closed':
      next.balance = event.balance;
      next.positions = account.positions.filter((p) => p.ticket !== event.closed.ticket);
      next.closed = add(event.closed, account.closed);
      next.orderRecords = add(event.record, account.orderRecords);
      next.deals = add(event.deal, account.deals);
      break;
  }
  return next;
}

/** The price a position would close at now: a buy sells at bid, a sell buys at ask. */
export function closingPrice(market: Market, symbol: string, side: Side): number {
  const { bid } = market[symbol];
  return side === 'buy' ? bid : askOf(symbol, bid);
}
export function openingPrice(market: Market, symbol: string, side: Side): number {
  return closingPrice(market, symbol, side === 'buy' ? 'sell' : 'buy');
}

/** Profit in cents. */
export function profitOf(position: Position, market: Market): number {
  const { contract, digits, usdBase } = instrument(position.symbol);
  const now = closingPrice(market, position.symbol, position.side);
  const move = position.side === 'buy' ? now - position.openPrice : position.openPrice - now;
  // Hundredths of a lot and cents of a dollar cancel out. With USD as the base,
  // dividing by the price converts to USD, and its decimal places cancel too.
  const profit = (move * position.volume * contract) / (usdBase ? now : 10 ** digits);
  return roundCents(profit) || 0;
}

/** Margin in cents. */
export function marginFor(symbol: string, volume: number, openPrice: number): number {
  const { contract, digits, usdBase } = instrument(symbol);
  const value = usdBase ? volume * contract : (volume * contract * openPrice) / 10 ** digits;
  return roundCents(value / LEVERAGE);
}

/** Money is in cents. */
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
  const profit = account.positions.reduce((sum, p) => sum + profitOf(p, market), 0);
  const margin = account.positions.reduce((sum, p) => sum + marginFor(p.symbol, p.volume, p.openPrice), 0);
  const equity = account.balance + profit;
  return {
    balance: account.balance,
    profit,
    equity,
    margin,
    freeMargin: equity - margin,
    marginLevel: margin > 0 ? (equity / margin) * 100 : null,
  };
}

function levelsAreValid(side: Side, reference: number, sl: number | null, tp: number | null): boolean {
  const sign = side === 'buy' ? 1 : -1;
  // Checked here because a server cannot trust that a request holds whole points.
  if (![sl, tp].every((level) => level === null || Number.isInteger(level))) return false;
  if (sl !== null && !(sl > 0 && (reference - sl) * sign > 0)) return false;
  if (tp !== null && !(tp > 0 && (tp - reference) * sign > 0)) return false;
  return true;
}

const volumeIsValid = (v: number) => Number.isInteger(v) && v >= MIN_VOLUME && v <= MAX_VOLUME;

const LEVELS_ERROR = 'Invalid S/L or T/P for this direction.';
const VOLUME_ERROR = `Volume must be between ${formatVolume(MIN_VOLUME)} and ${formatVolume(MAX_VOLUME)}.`;
const MONEY_ERROR = 'Not enough free margin for this volume.';

function opened(
  account: Account,
  details: Omit<Position, 'ticket' | 'openTime'>,
  order: PendingOrder | null,
  now: number,
): TradeEvent {
  const { symbol, side, volume, openPrice } = details;
  const ticket = account.nextId;
  return {
    type: 'opened',
    orderTicket: order && order.ticket,
    position: { ...details, ticket, openTime: now },
    record: { id: ticket + 1, symbol, type: order ? order.type : side, volume, price: openPrice, time: now, state: 'filled' },
    deal: { id: ticket + 2, symbol, side, volume, price: openPrice, entry: 'in', profit: 0, time: now },
    journal: {
      id: ticket + 3,
      time: now,
      text: `#${ticket} ${side} ${formatVolume(volume)} ${symbol} opened at ${formatPrice(symbol, openPrice)}`,
    },
    nextId: ticket + 4,
  };
}

function closed(account: Account, position: Position, market: Market, now: number, reason: CloseReason): TradeEvent {
  const { symbol, volume, ticket } = position;
  const id = account.nextId;
  const closePrice = closingPrice(market, symbol, position.side);
  const profit = profitOf(position, market);
  const side: Side = position.side === 'buy' ? 'sell' : 'buy';
  const why = reason === 'closed' ? '' : ` by ${reason}`;
  return {
    type: 'closed',
    closed: { ...position, closePrice, closeTime: now, profit, reason },
    balance: account.balance + profit,
    record: { id, symbol, type: side, volume, price: closePrice, time: now, state: 'filled' },
    deal: { id: id + 1, symbol, side, volume, price: closePrice, entry: 'out', profit, time: now },
    journal: {
      id: id + 2,
      time: now,
      text: `#${ticket} ${symbol} closed${why} at ${formatPrice(symbol, closePrice)}, ${formatMoney(profit)} USD`,
    },
    nextId: id + 3,
  };
}

function canceled(account: Account, order: PendingOrder, now: number, why: string): TradeEvent {
  const { ticket, symbol, type, volume, price } = order;
  const id = account.nextId;
  return {
    type: 'canceled',
    ticket,
    record: { id, symbol, type, volume, price, time: now, state: 'canceled' },
    journal: { id: id + 1, time: now, text: `#${ticket} ${type} ${symbol} canceled${why}` },
    nextId: id + 2,
  };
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

const refuse = (account: Account, error: string): Result => ({ account, events: [], error });
const accept = (account: Account, event: TradeEvent, message: string): Result => ({
  account: applyEvent(account, event),
  events: [event],
  message,
});

export function openAtMarket(account: Account, market: Market, request: MarketRequest, now: number): Result {
  const { symbol, side, volume, sl, tp, seenPrice, deviation } = request;
  if (!volumeIsValid(volume)) return refuse(account, VOLUME_ERROR);
  const openPrice = openingPrice(market, symbol, side);
  if (seenPrice !== undefined && deviation !== undefined && Math.abs(openPrice - seenPrice) > deviation) {
    return refuse(account, 'The price moved further than your deviation. Try again.');
  }
  if (!levelsAreValid(side, closingPrice(market, symbol, side), sl, tp)) return refuse(account, LEVELS_ERROR);
  if (marginFor(symbol, volume, openPrice) > summarize(account, market).freeMargin) {
    return refuse(account, MONEY_ERROR);
  }
  const event = opened(account, { symbol, side, volume, openPrice, sl, tp }, null, now);
  return accept(account, event, `${side} ${formatVolume(volume)} ${symbol} at ${formatPrice(symbol, openPrice)}`);
}

export type PendingRequest = Omit<PendingOrder, 'ticket' | 'time'>;

export function placePending(account: Account, market: Market, request: PendingRequest, now: number): Result {
  const { symbol, type, volume, price, sl, tp } = request;
  if (!volumeIsValid(volume)) return refuse(account, VOLUME_ERROR);
  const { bid } = market[symbol];
  const ask = askOf(symbol, bid);
  const priceIsValid =
    Number.isInteger(price) &&
    price > 0 &&
    { 'Buy Limit': price < ask, 'Sell Limit': price > bid, 'Buy Stop': price > ask, 'Sell Stop': price < bid }[type];
  if (!priceIsValid) return refuse(account, `Set a valid price for a ${type} order.`);
  if (!levelsAreValid(sideOf(type), price, sl, tp)) return refuse(account, LEVELS_ERROR);
  const ticket = account.nextId;
  const text = `#${ticket} ${type} ${formatVolume(volume)} ${symbol} placed at ${formatPrice(symbol, price)}`;
  const event: TradeEvent = {
    type: 'placed',
    order: { symbol, type, volume, price, sl, tp, ticket, time: now },
    journal: { id: ticket + 1, time: now, text },
    nextId: ticket + 2,
  };
  return accept(account, event, 'Order placed');
}

export function cancelPending(account: Account, ticket: number, now: number): Result {
  const order = account.orders.find((o) => o.ticket === ticket);
  if (!order) return refuse(account, 'That order is no longer waiting.');
  return accept(account, canceled(account, order, now, ''), 'Order deleted');
}

export function closePosition(account: Account, market: Market, ticket: number, now: number): Result {
  const position = account.positions.find((p) => p.ticket === ticket);
  if (!position) return refuse(account, 'That position is already closed.');
  const message = `Closed ${position.symbol} ${formatMoney(profitOf(position, market))} USD`;
  return accept(account, closed(account, position, market, now, 'closed'), message);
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
 * account, and no events, when nothing happened.
 */
export function applyPrices(before: Account, market: Market, now: number): Result {
  let account = before;
  const events: TradeEvent[] = [];
  const happened = (event: TradeEvent) => {
    account = applyEvent(account, event);
    events.push(event);
  };
  for (const position of before.positions) {
    const reason = hitLevel(position, market);
    if (reason) happened(closed(account, position, market, now, reason));
  }
  for (const order of before.orders) {
    if (!isTriggered(order, market)) continue;
    const { symbol, type, volume, sl, tp } = order;
    const side = sideOf(type);
    const openPrice = openingPrice(market, symbol, side);
    if (marginFor(symbol, volume, openPrice) > summarize(account, market).freeMargin) {
      happened(canceled(account, order, now, ': not enough free margin'));
    } else {
      happened(opened(account, { symbol, side, volume, openPrice, sl, tp }, order, now));
    }
  }
  for (;;) {
    const { marginLevel } = summarize(account, market);
    if (marginLevel === null || marginLevel >= STOP_OUT_LEVEL) break;
    const worst = account.positions.reduce((a, b) => (profitOf(b, market) < profitOf(a, market) ? b : a));
    happened(closed(account, worst, market, now, 'stop out'));
  }
  return { account, events };
}
