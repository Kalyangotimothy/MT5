import {
  askOf,
  formatClock,
  formatPrice,
  instrument,
  splitPrice,
  type SymbolMarket,
  SYMBOLS,
} from '@practice-terminal/engine';
import { memo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Empty, ServerStatus } from '../ui/parts';
import { colors, signColor, text } from '../ui/theme';
import type { ScreenProps } from './types';

function BigPrice({ symbol, value, color }: { symbol: string; value: number; color: string }) {
  const [start, large, raised] = splitPrice(symbol, value);
  return (
    <View style={styles.price}>
      <Text style={[styles.priceStart, { color }]}>{start}</Text>
      <Text style={[styles.priceLarge, { color }]}>{large}</Text>
      {raised !== '' && <Text style={[styles.priceRaised, { color }]}>{raised}</Text>}
    </View>
  );
}

type RowProps = { symbol: string; quote: SymbolMarket; stale: boolean; onPress: (symbol: string) => void };
const QuoteRow = memo(function QuoteRow({ symbol, quote, stale, onPress }: RowProps) {
  const { bid, direction, updatedAt, candles } = quote;
  const { spread } = instrument(symbol);
  const today = candles.D1[candles.D1.length - 1];
  const change = bid - today.o;
  const sign = change < 0 ? '−' : '+';
  const points = Math.abs(change);
  const percent = Math.abs((change / today.o) * 100).toFixed(2);
  const color = stale ? colors.muted : direction > 0 ? colors.up : colors.down;
  const ask = askOf(symbol, bid);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${symbol}, bid ${formatPrice(symbol, bid)}, ask ${formatPrice(symbol, ask)}`}
      onPress={() => onPress(symbol)}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={styles.names}>
        <Text style={[text.small, { color: stale ? colors.muted : signColor(change) }]} numberOfLines={1}>{`${sign}${points}  ${sign}${percent}%`}</Text>
        <Text style={styles.symbol}>{symbol}</Text>
        <Text style={text.small} numberOfLines={1}>{`${formatClock(updatedAt)} · ${spread}`}</Text>
      </View>
      <View style={styles.side}>
        <BigPrice symbol={symbol} value={bid} color={color} />
        <Text style={text.small}>L {formatPrice(symbol, today.l)}</Text>
      </View>
      <View style={styles.side}>
        <BigPrice symbol={symbol} value={ask} color={color} />
        <Text style={text.small}>H {formatPrice(symbol, today.h)}</Text>
      </View>
    </Pressable>
  );
});

export function Quotes({ shown: market, server, showSheet, openChart, openOrder }: ScreenProps) {
  const [query, setQuery] = useState('');
  const wanted = query.trim().toLowerCase();
  const shown = SYMBOLS.filter((s) => `${s} ${instrument(s).name}`.toLowerCase().includes(wanted));
  const choose = (symbol: string) =>
    showSheet({
      title: `${symbol} · ${instrument(symbol).name}`,
      options: [
        { label: 'Trade', onPress: () => openOrder(symbol) },
        { label: 'Chart', onPress: () => openChart(symbol) },
      ],
    });
  return (
    <View style={styles.page}>
      <Text accessibilityRole="header" style={[text.title, styles.title]}>
        Quotes
      </Text>
      <TextInput
        accessibilityLabel="Search symbols"
        placeholder="Search symbols"
        placeholderTextColor={colors.muted}
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
        autoCorrect={false}
        style={styles.search}
      />
      <ServerStatus server={server} />
      <FlatList
        data={market ? shown : []}
        extraData={market}
        keyExtractor={(s) => s}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => (
          <QuoteRow symbol={item} quote={market![item]} stale={server?.status === 'offline'} onPress={choose} />
        )}
        ListEmptyComponent={market ? <Empty>No symbols match that search.</Empty> : undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.surface },
  title: { paddingVertical: 12 },
  search: {
    height: 44,
    marginHorizontal: 16,
    marginBottom: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: colors.sunken,
    fontSize: 16,
    color: colors.ink,
  },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 74, paddingHorizontal: 12, gap: 8 },
  pressed: { backgroundColor: colors.sunken },
  names: { flex: 1, gap: 3 },
  symbol: { fontSize: 17, fontWeight: '700', color: colors.ink },
  side: { width: 94, alignItems: 'flex-end', gap: 3 },
  price: { flexDirection: 'row', alignItems: 'flex-end' },
  priceStart: { fontSize: 15, lineHeight: 24, fontVariant: ['tabular-nums'] },
  priceLarge: { fontSize: 25, lineHeight: 29, fontWeight: '700', fontVariant: ['tabular-nums'] },
  priceRaised: { fontSize: 14, lineHeight: 29, fontWeight: '700', paddingBottom: 6, fontVariant: ['tabular-nums'] },
});
