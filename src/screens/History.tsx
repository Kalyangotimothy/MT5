import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Account } from '../engine/account';
import { formatDateTime, formatMoney, formatPrice, formatVolume } from '../engine/format';
import { Empty, SummaryRow } from '../ui/parts';
import { colors, signColor, text } from '../ui/theme';
import type { ScreenProps } from './types';

const TABS = ['Positions', 'Orders', 'Deals'] as const;
type Tab = (typeof TABS)[number];
type Row = { id: number; symbol: string; what: string; detail: string; value: string; color: string; time: number };

function rowsFor(tab: Tab, account: Account): Row[] {
  switch (tab) {
    case 'Positions':
      return account.closed.map((c) => ({
        id: c.ticket,
        symbol: c.symbol,
        what: `${c.side} ${formatVolume(c.volume)}`,
        detail:
          `${formatPrice(c.symbol, c.openPrice)} → ${formatPrice(c.symbol, c.closePrice)}` +
          (c.reason === 'closed' ? '' : ` · ${c.reason}`),
        value: formatMoney(c.profit),
        color: signColor(c.profit),
        time: c.closeTime,
      }));
    case 'Orders':
      return account.orderRecords.map((o) => ({
        id: o.id,
        symbol: o.symbol,
        what: `${o.type} ${formatVolume(o.volume)}`,
        detail: `at ${formatPrice(o.symbol, o.price)}`,
        value: o.state,
        color: colors.ink,
        time: o.time,
      }));
    case 'Deals':
      return account.deals.map((d) => ({
        id: d.id,
        symbol: d.symbol ?? 'Balance',
        what: d.symbol ? `${d.side} ${formatVolume(d.volume)}, ${d.entry}` : '',
        detail: d.symbol ? `at ${formatPrice(d.symbol, d.price)}` : 'Practice deposit',
        value: d.entry === 'in' ? '' : formatMoney(d.profit),
        color: signColor(d.profit),
        time: d.time,
      }));
  }
}

function summaryFor(tab: Tab, account: Account): [string, string][] {
  if (tab === 'Orders') {
    const filled = account.orderRecords.filter((o) => o.state === 'filled').length;
    return [
      ['Filled', String(filled)],
      ['Canceled', String(account.orderRecords.length - filled)],
    ];
  }
  return [
    ['Deposit', formatMoney(account.startBalance)],
    // Taken from the balance, so it stays right after old rows are dropped.
    ['Profit', formatMoney(account.balance - account.startBalance)],
    ['Balance', formatMoney(account.balance)],
  ];
}

export function History({ terminal: { account } }: ScreenProps) {
  const [tab, setTab] = useState<Tab>('Positions');
  const rows = useMemo(() => rowsFor(tab, account), [tab, account]);
  return (
    <View style={styles.page}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={text.title}>
          History
        </Text>
        <View style={styles.tabs}>
          {TABS.map((t) => (
            <Pressable
              key={t}
              accessibilityRole="tab"
              accessibilityState={{ selected: t === tab }}
              onPress={() => setTab(t)}
              style={[styles.tab, t === tab && styles.tabOn]}
            >
              <Text style={text.strong}>{t}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      <FlatList
        style={styles.list}
        data={rows}
        keyExtractor={(r) => String(r.id)}
        ListEmptyComponent={<Empty>Nothing here yet. Practice trades you make show up in this list.</Empty>}
        renderItem={({ item: r }) => (
          <View style={styles.row}>
            <View style={styles.left}>
              <Text style={styles.name}>
                <Text style={styles.symbol}>{r.symbol}</Text> {r.what}
              </Text>
              <Text style={text.detail}>{r.detail}</Text>
            </View>
            <View style={styles.right}>
              <Text style={[styles.value, { color: r.color }]}>{r.value}</Text>
              <Text style={text.small}>{formatDateTime(r.time)}</Text>
            </View>
          </View>
        )}
      />
      <View style={styles.summary}>
        {summaryFor(tab, account).map(([name, value]) => (
          <SummaryRow key={name} name={name} value={value} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.surface },
  header: { padding: 12, gap: 12, borderBottomWidth: 1, borderBottomColor: colors.line },
  tabs: { flexDirection: 'row', gap: 4, padding: 3, borderRadius: 11, backgroundColor: colors.sunken },
  tab: { flex: 1, height: 44, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  tabOn: { backgroundColor: colors.surface },
  list: { flex: 1 },
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: colors.line },
  left: { flex: 1, gap: 4 },
  right: { alignItems: 'flex-end', gap: 4 },
  name: { fontSize: 16, color: colors.ink },
  symbol: { fontWeight: '700' },
  value: { fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  summary: { paddingVertical: 12, paddingHorizontal: 16, gap: 6, borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: '#f7f8fa' },
});
