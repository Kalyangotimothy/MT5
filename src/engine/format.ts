import { instrument } from './instruments';

export const formatPrice = (symbol: string, value: number) => value.toFixed(instrument(symbol).digits);

export const formatVolume = (value: number) => value.toFixed(2);

export function formatMoney(value: number): string {
  const text = Math.abs(value).toFixed(2);
  const sign = value < 0 && Number(text) !== 0 ? '−' : '';
  return sign + text.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** Splits a price into normal, large and raised digits, as quote lists show it. */
export function splitPrice(symbol: string, value: number): [string, string, string] {
  const text = formatPrice(symbol, value);
  if (instrument(symbol).digits === 2) return [text.slice(0, -2), text.slice(-2), ''];
  return [text.slice(0, -3), text.slice(-3, -1), text.slice(-1)];
}

/** Reads a typed price. Null when empty, NaN when it is not a number. */
export function parsePrice(text: string): number | null {
  const trimmed = text.trim().replace(',', '.');
  return trimmed === '' ? null : Number(trimmed);
}

const two = (n: number) => String(n).padStart(2, '0');

export function formatClock(time: number): string {
  const d = new Date(time);
  return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
}
export function formatDateTime(time: number): string {
  const d = new Date(time);
  return `${d.getFullYear()}.${two(d.getMonth() + 1)}.${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** Chart axis label. `daily` bars start at midnight UTC, so their date is read in UTC. */
export function formatAxis(time: number, daily: boolean): string {
  const d = new Date(time);
  if (daily) return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${two(d.getHours())}:${two(d.getMinutes())}`;
}
