import {
  closingPrice,
  formatMoney,
  formatPrice,
  formatVolume,
  profitOf,
  summarize,
} from '@practice-terminal/engine';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { PAUSED } from '../state/terminal';
import { Button, Empty, IconButton, SummaryRow } from '../ui/parts';
import { colors, signColor, text } from '../ui/theme';
import type { ScreenProps } from './types';

export function Trade({ terminal, server, dispatch, openChart, openOrder }: ScreenProps) {
  const { account, market } = terminal;
  const [openTicket, setOpenTicket] = useState<number | null>(null);
  const s = summarize(account, market);
  const level = (symbol: string, value: number | null) => (value === null ? '–' : formatPrice(symbol, value));

  return (
    <View style={styles.page}>
      <View style={styles.header}>
        <View style={styles.headerSpace} />
        <View style={styles.headerText}>
          <Text accessibilityRole="header" style={text.small}>
            Trade · floating practice profit
          </Text>
          <Text style={[styles.total, { color: signColor(s.profit) }]}>{formatMoney(s.profit)} USD</Text>
        </View>
        <IconButton icon="plus" label="New order" onPress={() => openOrder()} color={colors.up} />
      </View>
      {server && <Text style={styles.paused}>{PAUSED}</Text>}
      <ScrollView>
        <View style={styles.summary}>
          <SummaryRow name="Balance" value={formatMoney(s.balance)} />
          <SummaryRow name="Equity" value={formatMoney(s.equity)} />
          <SummaryRow name="Margin" value={formatMoney(s.margin)} />
          <SummaryRow name="Free margin" value={formatMoney(s.freeMargin)} />
          <SummaryRow name="Margin level (%)" value={s.marginLevel === null ? '–' : formatMoney(s.marginLevel * 100)} />
        </View>

        <Text accessibilityRole="header" style={styles.section}>
          Positions
        </Text>
        {account.positions.length === 0 && <Empty>No open positions. Tap + to place a practice order.</Empty>}
        {account.positions.map((p) => {
          const profit = profitOf(p, market);
          const open = openTicket === p.ticket;
          return (
            <View key={p.ticket} style={styles.item}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
                onPress={() => setOpenTicket(open ? null : p.ticket)}
                style={styles.row}
              >
                <View style={styles.rowText}>
                  <Text style={styles.name}>
                    <Text style={styles.symbol}>{p.symbol}</Text>{' '}
                    <Text style={{ color: p.side === 'buy' ? colors.up : colors.down }}>
                      {p.side} {formatVolume(p.volume)}
                    </Text>
                  </Text>
                  <Text style={text.detail}>
                    {formatPrice(p.symbol, p.openPrice)} → {formatPrice(p.symbol, closingPrice(market, p.symbol, p.side))}
                  </Text>
                </View>
                <Text style={[styles.profit, { color: signColor(profit) }]}>{formatMoney(profit)}</Text>
              </Pressable>
              {open && (
                <View style={styles.more}>
                  <View style={styles.pair}>
                    <Text style={[text.detail, styles.half]}>S/L: {level(p.symbol, p.sl)}</Text>
                    <Text style={[text.detail, styles.half]}>T/P: {level(p.symbol, p.tp)}</Text>
                  </View>
                  <Text style={text.detail}>#{p.ticket}</Text>
                  <View style={styles.pair}>
                    <Button label="Chart" kind="outline" onPress={() => openChart(p.symbol)} />
                    <Button
                      label="Close position"
                      onPress={() => dispatch({ type: 'close', now: Date.now(), ticket: p.ticket })}
                    />
                  </View>
                </View>
              )}
            </View>
          );
        })}

        {account.orders.length > 0 && (
          <Text accessibilityRole="header" style={styles.section}>
            Orders
          </Text>
        )}
        {account.orders.map((o) => (
          <View key={o.ticket} style={[styles.item, styles.row]}>
            <View style={styles.rowText}>
              <Text style={styles.name}>
                <Text style={styles.symbol}>{o.symbol}</Text> {o.type} {formatVolume(o.volume)}
              </Text>
              <Text style={text.detail}>at {formatPrice(o.symbol, o.price)} · placed</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Delete order ${o.ticket}`}
              onPress={() => dispatch({ type: 'cancel', now: Date.now(), ticket: o.ticket })}
              style={styles.delete}
            >
              <Text style={styles.deleteText}>Delete</Text>
            </Pressable>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.surface },
  header: { flexDirection: 'row', alignItems: 'center', padding: 8, borderBottomWidth: 1, borderBottomColor: colors.line },
  headerSpace: { width: 44 },
  headerText: { flex: 1, alignItems: 'center' },
  total: { fontSize: 20, fontWeight: '700', fontVariant: ['tabular-nums'] },
  paused: { paddingVertical: 9, paddingHorizontal: 16, fontSize: 13, lineHeight: 18, color: colors.ink, backgroundColor: colors.sunken },
  summary: { paddingVertical: 12, paddingHorizontal: 16, gap: 7 },
  section: { paddingVertical: 9, paddingHorizontal: 16, fontSize: 13, fontWeight: '700', color: '#4a5361', backgroundColor: colors.sunken },
  item: { borderBottomWidth: 1, borderBottomColor: colors.line },
  row: { minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9, paddingHorizontal: 16 },
  rowText: { flex: 1, gap: 4 },
  name: { fontSize: 16, color: colors.ink },
  symbol: { fontWeight: '700' },
  profit: { fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
  more: { paddingHorizontal: 16, paddingBottom: 12, gap: 8 },
  pair: { flexDirection: 'row', gap: 10 },
  half: { flex: 1 },
  delete: { height: 44, justifyContent: 'center', paddingLeft: 12 },
  deleteText: { fontSize: 15, color: '#b52626' },
});
