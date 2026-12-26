export type Instrument = {
  symbol: string;
  name: string;
  /** Decimal places in a quoted price. */
  digits: number;
  /** Invented starting price for a new practice market. */
  startPrice: number;
  /** Fixed spread, in points (the last decimal place). */
  spread: number;
  /** Units in one lot. */
  contract: number;
  /** Typical daily move, as a fraction of the price. */
  dailyMove: number;
  /** True when USD is the base currency, so profit has to be converted to USD. */
  usdBase: boolean;
};

const list: Instrument[] = [
  { symbol: 'EURUSD', name: 'Euro / US Dollar', digits: 5, startPrice: 1.08452, spread: 12, contract: 100000, dailyMove: 0.005, usdBase: false },
  { symbol: 'GBPUSD', name: 'Pound / US Dollar', digits: 5, startPrice: 1.27136, spread: 15, contract: 100000, dailyMove: 0.006, usdBase: false },
  { symbol: 'USDJPY', name: 'US Dollar / Yen', digits: 3, startPrice: 151.284, spread: 14, contract: 100000, dailyMove: 0.006, usdBase: true },
  { symbol: 'AUDUSD', name: 'Australian Dollar / US Dollar', digits: 5, startPrice: 0.65817, spread: 13, contract: 100000, dailyMove: 0.007, usdBase: false },
  { symbol: 'USDCHF', name: 'US Dollar / Swiss Franc', digits: 5, startPrice: 0.88264, spread: 16, contract: 100000, dailyMove: 0.005, usdBase: true },
  { symbol: 'XAUUSD', name: 'Gold / US Dollar', digits: 2, startPrice: 2345.18, spread: 22, contract: 100, dailyMove: 0.01, usdBase: false },
  { symbol: 'BTCUSD', name: 'Bitcoin / US Dollar', digits: 2, startPrice: 64218.4, spread: 1500, contract: 1, dailyMove: 0.025, usdBase: false },
];

export const SYMBOLS = list.map((i) => i.symbol);

const bySymbol = new Map(list.map((i) => [i.symbol, i]));

export function instrument(symbol: string): Instrument {
  const found = bySymbol.get(symbol);
  if (!found) throw new Error(`Unknown symbol ${symbol}`);
  return found;
}

export function pointSize(symbol: string): number {
  return Math.pow(10, -instrument(symbol).digits);
}

export function roundPrice(symbol: string, price: number): number {
  return Number(price.toFixed(instrument(symbol).digits));
}
