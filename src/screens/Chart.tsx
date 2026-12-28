import {
  formatPrice,
  formatVolume,
  instrument,
  openingPrice,
  type Side,
  SYMBOLS,
  type Timeframe,
  TIMEFRAMES,
} from '@practice-terminal/engine';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CandleChart } from '../ui/CandleChart';
import { Empty, IconButton, ServerStatus } from '../ui/parts';
import { colors } from '../ui/theme';
import type { ScreenProps } from './types';

type Props = ScreenProps & { timeframe: Timeframe; setTimeframe: (t: Timeframe) => void };

export function Chart(props: Props) {
  const { terminal, shown: market, server, dispatch, symbol, setSymbol, volume, changeVolume, openOrder, showSheet, timeframe, setTimeframe } = props;
  const { chart } = terminal;
  const [choosing, setChoosing] = useState(false);
  const [crosshair, setCrosshair] = useState(false);
  const quote = market?.[symbol];
  const candles = quote?.candles[timeframe] ?? [];
  // Today's candle arrives with the prices, the rest of a chart after it.
  const ready = quote && (!server || candles.length > 1);

  const trade = (side: Side) =>
    dispatch({ type: 'open', now: Date.now(), request: { symbol, side, volume, sl: null, tp: null } });
  const chooseSymbol = () =>
    showSheet({
      title: 'Symbol',
      options: SYMBOLS.map((s) => ({
        label: s,
        selected: s === symbol,
        onPress: () => {
          setSymbol(s);
          showSheet(null);
        },
      })),
    });

  return (
    <View style={styles.page}>
      <View style={styles.tools}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Timeframe ${timeframe}`}
          accessibilityState={{ expanded: choosing }}
          onPress={() => setChoosing(!choosing)}
          style={[styles.frame, choosing && styles.selected]}
        >
          <Text style={styles.frameText}>{timeframe}</Text>
        </Pressable>
        <View style={styles.space} />
        <IconButton icon="crosshair" label="Crosshair" on={crosshair} onPress={() => setCrosshair(!crosshair)} />
        <IconButton
          icon="average"
          label="Moving average"
          on={chart.movingAverage}
          onPress={() => dispatch({ type: 'chart', change: { movingAverage: !chart.movingAverage } })}
        />
        <IconButton
          icon="oneTap"
          label="One-tap trading panel"
          on={chart.oneTap}
          onPress={() => dispatch({ type: 'chart', change: { oneTap: !chart.oneTap } })}
        />
        <Pressable accessibilityRole="button" onPress={() => openOrder()} style={styles.trade}>
          <Text style={styles.tradeText}>Trade</Text>
        </Pressable>
      </View>

      {choosing && (
        <View style={styles.frames}>
          {TIMEFRAMES.map((t) => (
            <Pressable
              key={t}
              accessibilityRole="button"
              accessibilityState={{ selected: t === timeframe }}
              onPress={() => {
                setTimeframe(t);
                setChoosing(false);
              }}
              style={[styles.frameOption, t === timeframe && styles.selected]}
            >
              <Text style={[styles.frameOptionText, t === timeframe && { color: colors.up }]}>{t}</Text>
            </Pressable>
          ))}
        </View>
      )}

      <ServerStatus server={server} />
      {chart.oneTap && !server && (
        <View style={styles.oneTap}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Sell ${symbol} at ${formatPrice(symbol, terminal.market[symbol].bid)}`}
            onPress={() => trade('sell')}
            style={({ pressed }) => [styles.side, { backgroundColor: colors.down }, pressed && styles.pressed]}
          >
            <Text style={styles.sideName}>SELL</Text>
            <Text style={styles.sidePrice} numberOfLines={1} adjustsFontSizeToFit>{formatPrice(symbol, terminal.market[symbol].bid)}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Less volume" onPress={() => changeVolume(-1)} style={styles.volumeButton}>
            <Text style={styles.volumeSign}>−</Text>
          </Pressable>
          <Text style={styles.volume}>{formatVolume(volume)}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="More volume" onPress={() => changeVolume(1)} style={styles.volumeButton}>
            <Text style={styles.volumeSign}>+</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Buy ${symbol} at ${formatPrice(symbol, openingPrice(terminal.market, symbol, 'buy'))}`}
            onPress={() => trade('buy')}
            style={({ pressed }) => [styles.side, styles.buySide, pressed && styles.pressed]}
          >
            <Text style={styles.sideName}>BUY</Text>
            <Text style={styles.sidePrice} numberOfLines={1} adjustsFontSizeToFit>{formatPrice(symbol, openingPrice(terminal.market, symbol, 'buy'))}</Text>
          </Pressable>
        </View>
      )}

      <View style={styles.space}>
        {ready ? (
          <CandleChart
            symbol={symbol}
            candles={candles}
            bid={quote.bid}
            daily={timeframe === 'D1'}
            showAverage={chart.movingAverage}
            showRsi={chart.rsi}
            crosshair={crosshair}
          />
        ) : (
          <View style={styles.loading}>
            <Empty>{server?.status === 'offline' ? 'The chart appears when the server is back.' : 'Loading candles'}</Empty>
          </View>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${symbol}, change symbol`}
          onPress={chooseSymbol}
          hitSlop={8}
          style={styles.symbol}
        >
          <Text style={styles.symbolText}>
            <Text style={styles.symbolName}>{symbol} ▾</Text> {timeframe}
            {'\n'}
            {instrument(symbol).name}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.surface },
  space: { flex: 1 },
  tools: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 8 },
  frame: { minWidth: 52, height: 44, borderRadius: 10, backgroundColor: colors.sunken, alignItems: 'center', justifyContent: 'center' },
  frameText: { fontSize: 17, fontWeight: '600', color: colors.ink },
  selected: { backgroundColor: colors.selected },
  trade: { height: 44, paddingHorizontal: 10, justifyContent: 'center' },
  tradeText: { fontSize: 16, fontWeight: '600', color: colors.up },
  frames: { flexDirection: 'row', gap: 4, paddingHorizontal: 12, paddingBottom: 8 },
  frameOption: { flex: 1, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  frameOptionText: { fontSize: 14, fontWeight: '600', color: colors.inkSoft },
  oneTap: { flexDirection: 'row', alignItems: 'center', height: 52 },
  side: { flex: 1, height: 52, justifyContent: 'center', paddingHorizontal: 8 },
  buySide: { backgroundColor: colors.up, alignItems: 'flex-end' },
  pressed: { opacity: 0.6 },
  sideName: { fontSize: 11, color: '#ffffff' },
  sidePrice: { fontSize: 17, fontWeight: '700', color: '#ffffff', fontVariant: ['tabular-nums'] },
  volumeButton: { width: 42, height: 52, alignItems: 'center', justifyContent: 'center' },
  volumeSign: { fontSize: 22, color: colors.ink },
  volume: { width: 48, fontSize: 16, fontWeight: '600', color: colors.ink, textAlign: 'center', fontVariant: ['tabular-nums'] },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  symbol: { position: 'absolute', left: 8, top: 6 },
  symbolText: { fontSize: 13, lineHeight: 18, color: colors.inkSoft },
  symbolName: { fontWeight: '700', color: colors.up },
});
