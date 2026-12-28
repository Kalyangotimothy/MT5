/** Both return one value per input, null where there is not enough data yet. */

export function movingAverage(closes: number[], period: number): (number | null)[] {
  return closes.map((_, i) => {
    if (i < period - 1) return null;
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) sum += closes[j];
    return sum / period;
  });
}

/** RSI from plain averages of the gains and losses. */
export function rsi(closes: number[], period: number): (number | null)[] {
  return closes.map((_, i) => {
    if (i < period) return null;
    let gain = 0;
    let loss = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const change = closes[j] - closes[j - 1];
      if (change > 0) gain += change;
      else loss -= change;
    }
    return gain + loss === 0 ? 50 : (100 * gain) / (gain + loss);
  });
}
