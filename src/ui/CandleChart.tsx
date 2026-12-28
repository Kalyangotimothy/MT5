import {
  type Candle,
  formatAxis,
  formatDateTime,
  formatPrice,
  movingAverage,
  rsi,
} from '@practice-terminal/engine';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { colors } from './theme';

const SCALE_WIDTH = 64;
const AXIS_HEIGHT = 20;
const STEP = 8;
const MA_PERIOD = 8;
const RSI_PERIOD = 14;
const PRICE_LINES = [0.15, 0.32, 0.5, 0.68, 0.85];

type Props = {
  symbol: string;
  candles: Candle[];
  bid: number;
  daily: boolean;
  showAverage: boolean;
  showRsi: boolean;
  crosshair: boolean;
};

export function CandleChart({ symbol, candles, bid, daily, showAverage, showRsi, crosshair }: Props) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [touchX, setTouchX] = useState<number | null>(null);
  const move = (e: GestureResponderEvent) => setTouchX(e.nativeEvent.locationX);

  return (
    <View
      style={styles.area}
      onLayout={(e) => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}
    >
      {size.width > SCALE_WIDTH + STEP * 2 && size.height > 120 && (
        <Plot {...{ symbol, candles, bid, daily, showAverage, showRsi, crosshair, touchX }} {...size} />
      )}
      {crosshair && (
        <View
          accessibilityLabel="Drag to move the crosshair"
          style={StyleSheet.absoluteFill}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderGrant={move}
          onResponderMove={move}
        />
      )}
    </View>
  );
}

type PlotProps = Props & { width: number; height: number; touchX: number | null };

function Plot(props: PlotProps) {
  const { symbol, candles, bid, daily, showAverage, showRsi, crosshair, touchX, width, height } = props;
  const right = width - SCALE_WIDTH;
  const bottom = height - AXIS_HEIGHT;
  const priceHeight = showRsi ? Math.round(bottom * 0.74) : bottom;
  const count = Math.min(candles.length, Math.floor((right - 4) / STEP));
  const first = candles.length - count;
  const xOf = (i: number) => right - (count - i - 0.5) * STEP - 2;

  const view = useMemo(() => {
    const closes = candles.map((c) => c.c);
    const shown = candles.slice(first);
    const average = movingAverage(closes, MA_PERIOD).slice(first);
    const strength = rsi(closes, RSI_PERIOD).slice(first);
    // The average can lie outside the shown candles, because it also covers earlier ones.
    const line = showAverage ? average.filter((v) => v !== null) : [];
    const high = Math.max(...shown.map((c) => c.h), ...line);
    const low = Math.min(...shown.map((c) => c.l), ...line);
    const pad = (high - low || high * 0.001) * 0.08;
    return { shown, average, strength, top: high + pad, span: high - low + 2 * pad || 2 * pad };
  }, [candles, first, showAverage]);

  const { shown, top, span } = view;
  const yOf = (price: number) => ((top - price) / span) * priceHeight;
  const strengthY = (value: number) => bottom - 6 - (value / 100) * (bottom - priceHeight - 12);

  let up = '';
  let down = '';
  shown.forEach((c, i) => {
    const x = xOf(i);
    const bodyTop = yOf(Math.max(c.o, c.c));
    const bodyBottom = Math.max(yOf(Math.min(c.o, c.c)), bodyTop + 1);
    const d =
      `M${x} ${yOf(c.h)}V${bodyTop}M${x} ${bodyBottom}V${yOf(c.l)}` +
      `M${x - 2.6} ${bodyTop}h5.2V${bodyBottom}h-5.2z`;
    if (c.c >= c.o) up += d;
    else down += d;
  });
  const line = (values: (number | null)[], toY: (v: number) => number) =>
    values.reduce<string>((d, v, i) => (v === null ? d : `${d}${d ? 'L' : 'M'}${xOf(i)} ${toY(v)}`), '');

  const labelEvery = Math.max(1, Math.round((daily ? 60 : 84) / STEP));
  const timeMarks = shown.map((_, i) => i).filter((i) => i % labelEvery === Math.floor(labelEvery / 2) && xOf(i) < right - 30);
  const bidY = Math.min(priceHeight, Math.max(0, yOf(bid)));

  const picked =
    touchX === null ? Math.floor(count * 0.6) : Math.min(count - 1, Math.max(0, Math.round((touchX - xOf(0)) / STEP)));
  const bar = shown[picked];

  const grid =
    PRICE_LINES.map((f) => `M0 ${f * priceHeight}H${right}`).join('') + timeMarks.map((i) => `M${xOf(i)} 0V${bottom}`).join('');

  return (
    <>
      <Svg width={width} height={height} accessibilityLabel={`${symbol} candlestick chart with invented prices`}>
        <Path d={grid} stroke={colors.line} />
        {up !== '' && <Path d={up} stroke={colors.candleUp} fill={colors.surface} strokeWidth={1.4} />}
        {down !== '' && <Path d={down} stroke={colors.down} fill={colors.down} strokeWidth={1.4} />}
        {showAverage && <Path d={line(view.average, yOf)} stroke={colors.average} strokeWidth={1.8} fill="none" />}
        <Path d={`M0 ${bidY}H${right}`} stroke={colors.muted} strokeDasharray="4 3" />
        {showRsi && (
          <>
            <Path d={`M0 ${priceHeight}H${width}`} stroke={colors.rule} />
            <Path d={`M0 ${strengthY(70)}H${right}M0 ${strengthY(30)}H${right}`} stroke={colors.rule} strokeDasharray="3 3" />
            <Path d={line(view.strength, strengthY)} stroke={colors.up} strokeWidth={1.5} fill="none" />
          </>
        )}
        <Path d={`M${right} 0V${bottom}H0`} stroke={colors.rule} fill="none" />
        {crosshair && <Path d={`M${xOf(picked)} 0V${bottom}M0 ${yOf(bar.c)}H${right}`} stroke={colors.ink} />}
      </Svg>
      {PRICE_LINES.map((f) => (
        <Text key={f} style={[styles.scale, { top: f * priceHeight - 7 }]}>
          {formatPrice(symbol, top - f * span)}
        </Text>
      ))}
      {timeMarks.map((i) => (
        <Text key={i} style={[styles.time, { left: xOf(i) - 45 }]}>
          {formatAxis(shown[i].t, daily)}
        </Text>
      ))}
      {showRsi && (
        <>
          <Text style={[styles.scale, { top: strengthY(70) - 7 }]}>70</Text>
          <Text style={[styles.scale, { top: strengthY(30) - 7 }]}>30</Text>
          <Text style={[styles.rsiName, { top: priceHeight + 3 }]}>RSI ({RSI_PERIOD})</Text>
        </>
      )}
      <Text style={[styles.bid, { top: bidY - 9 }]}>{formatPrice(symbol, bid)}</Text>
      {crosshair && (
        <View style={styles.readout}>
          <Text style={styles.readoutText}>
            {daily ? formatAxis(bar.t, true) : formatDateTime(bar.t)}
            {'\n'}O {formatPrice(symbol, bar.o)}  H {formatPrice(symbol, bar.h)}
            {'\n'}L {formatPrice(symbol, bar.l)}  C {formatPrice(symbol, bar.c)}
          </Text>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  area: { flex: 1, overflow: 'hidden', backgroundColor: colors.surface },
  scale: { position: 'absolute', right: 4, fontSize: 11, lineHeight: 14, color: colors.muted, fontVariant: ['tabular-nums'] },
  time: { position: 'absolute', bottom: 3, width: 90, fontSize: 10, lineHeight: 13, color: colors.muted, textAlign: 'center' },
  rsiName: { position: 'absolute', left: 8, fontSize: 11, color: colors.inkSoft },
  bid: {
    position: 'absolute',
    right: 0,
    minWidth: SCALE_WIDTH,
    paddingHorizontal: 4,
    fontSize: 11,
    lineHeight: 18,
    textAlign: 'right',
    color: '#ffffff',
    backgroundColor: colors.ink,
    fontVariant: ['tabular-nums'],
  },
  readout: {
    position: 'absolute',
    left: 8,
    top: 44,
    padding: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.rule,
    backgroundColor: colors.surface,
  },
  readoutText: { fontSize: 12, lineHeight: 16, color: colors.ink, fontVariant: ['tabular-nums'] },
});
