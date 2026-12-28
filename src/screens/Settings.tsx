import { formatDateTime, formatMoney, LEVERAGE, STOP_OUT_LEVEL } from '@practice-terminal/engine';
import { useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { serverAddress } from '../state/serverMarket';
import { START_BALANCES, type ChartSettings } from '../state/terminal';
import { Icon, TileIcon, type IconName } from '../ui/Icon';
import { PageHeader, ServerStatus } from '../ui/parts';
import { colors, text } from '../ui/theme';
import type { ScreenProps } from './types';

export type SettingsPage = 'main' | 'charts' | 'server' | 'journal' | 'about';
type Row = { name: string; detail: string; icon: IconName; tint: string; onPress?: () => void };

type Props = ScreenProps & { page: SettingsPage; setPage: (page: SettingsPage) => void };

export function Settings(props: Props) {
  const { terminal, dispatch, showSheet, notify, page, setPage } = props;
  const { account } = terminal;
  const back = () => setPage('main');

  if (page === 'charts') return <Charts {...props} onBack={back} />;
  if (page === 'server') return <PriceServer {...props} onBack={back} />;
  if (page === 'journal') {
    return (
      <View style={styles.page}>
        <PageHeader title="Journal" onBack={back} />
        <FlatList
          data={account.journal}
          keyExtractor={(j) => String(j.id)}
          renderItem={({ item }) => (
            <View style={styles.entry}>
              <Text style={text.small}>{formatDateTime(item.time)}</Text>
              <Text style={text.body}>{item.text}</Text>
            </View>
          )}
        />
      </View>
    );
  }
  if (page === 'about') {
    return (
      <View style={styles.page}>
        <PageHeader title="About" onBack={back} />
        <ScrollView contentContainerStyle={styles.about}>
          <Text style={styles.paragraph}>
            Practice Terminal is a study project. It is not a broker and is not connected to one.
          </Text>
          <Text style={styles.paragraph}>
            Every price, candle and result is invented, on this phone or by the practice price server you connect to. The charts do not follow real markets, so results
            here say nothing about how a real trade would have done.
          </Text>
          <Text style={styles.paragraph}>
            The practice account uses 1:{LEVERAGE} leverage. When the margin level falls below {STOP_OUT_LEVEL}%,
            positions are closed starting with the largest loss. The phone's own market stands still while the app is closed or shows
            server prices.
          </Text>
        </ScrollView>
      </View>
    );
  }

  const newAccount = () =>
    showSheet({
      title: 'Start a new practice account? This clears your positions, orders, history and journal.',
      options: START_BALANCES.map((balance) => ({
        label: `Start with ${formatMoney(balance)} USD`,
        danger: true,
        onPress: () => {
          dispatch({ type: 'reset', now: Date.now(), balance });
          showSheet(null);
        },
      })),
    });

  const groups: Row[][] = [
    [
      { name: 'New account', detail: 'Start practice again', icon: 'account', tint: '#2f8f4e', onPress: newAccount },
      { name: 'Mailbox', detail: 'Not included', icon: 'mailbox', tint: '#2378b5' },
      { name: 'News', detail: 'Not included', icon: 'news', tint: '#b36a00' },
      { name: 'Economic calendar', detail: 'Not included', icon: 'calendar', tint: '#b53a3a' },
    ],
    [
      { name: 'Messages', detail: 'Not included', icon: 'messages', tint: '#4a5fb0' },
      { name: 'Community', detail: 'Not included', icon: 'community', tint: '#5b4a9c' },
    ],
    [
      { name: 'One-time password', detail: 'Not included', icon: 'password', tint: '#2f8f4e' },
      { name: 'Language', detail: 'English only', icon: 'language', tint: '#2378b5' },
      { name: 'Charts', detail: 'Indicators and trading panel', icon: 'chart', tint: '#1463d8', onPress: () => setPage('charts') },
      {
        name: 'Price server',
        detail: terminal.server.on ? 'On' : 'Off',
        icon: 'quotes',
        tint: '#17806d',
        onPress: () => setPage('server'),
      },
      { name: 'Journal', detail: 'Activity log', icon: 'journal', tint: '#5a6472', onPress: () => setPage('journal') },
      { name: 'About', detail: 'What is simulated', icon: 'about', tint: '#14181f', onPress: () => setPage('about') },
    ],
  ];

  return (
    <View style={styles.page}>
      <Text accessibilityRole="header" style={[text.title, styles.title]}>
        Settings
      </Text>
      <ScrollView contentContainerStyle={styles.groups}>
        <View style={styles.account}>
          <Text style={text.title}>Practice account</Text>
          <Text style={text.detail}>No broker · stays on this phone</Text>
          <Text style={text.body}>{`${formatMoney(account.balance)} USD · 1:${LEVERAGE} · hedging`}</Text>
        </View>
        {groups.map((rows) => (
          <View key={rows[0].name} style={styles.group}>
            {rows.map((r) => (
              <Pressable
                key={r.name}
                accessibilityRole="button"
                onPress={r.onPress ?? (() => notify(`${r.name}: ${r.detail.toLowerCase()} in the practice app`))}
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}
              >
                <TileIcon name={r.icon} tint={r.tint} />
                <View style={styles.rowText}>
                  <Text style={styles.name}>{r.name}</Text>
                  <Text style={text.small}>{r.detail}</Text>
                </View>
                {r.onPress && <Icon name="forward" size={18} color="#7b8594" width={2} />}
              </Pressable>
            ))}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const CHART_ROWS: [keyof ChartSettings, string][] = [
  ['movingAverage', 'Moving average (8)'],
  ['rsi', 'RSI (14)'],
  ['oneTap', 'One-tap trading panel'],
];

function Charts({ terminal, dispatch, onBack }: ScreenProps & { onBack: () => void }) {
  return (
    <View style={styles.page}>
      <PageHeader title="Charts" onBack={onBack} />
      <View style={[styles.group, styles.spaced]}>
        {CHART_ROWS.map(([key, name]) => (
          <View key={key} style={styles.row}>
            <Text style={[styles.name, styles.rowText]}>{name}</Text>
            <Switch
              accessibilityLabel={name}
              value={terminal.chart[key]}
              onValueChange={(value) => dispatch({ type: 'chart', change: { [key]: value } })}
              trackColor={{ true: colors.up, false: colors.rule }}
              thumbColor="#ffffff"
            />
          </View>
        ))}
      </View>
    </View>
  );
}

function PriceServer({ terminal, server, dispatch, notify, onBack }: ScreenProps & { onBack: () => void }) {
  const { address, on } = terminal.server;
  const [typed, setTyped] = useState(address);
  const use = (value: boolean) => {
    const valid = serverAddress(typed);
    if (value && !valid) return notify('Enter an address such as http://localhost:8090');
    dispatch({ type: 'server', change: { on: value, address: valid ?? address } });
  };
  return (
    <View style={styles.page}>
      <PageHeader title="Price server" onBack={onBack} />
      <View style={[styles.group, styles.spaced]}>
        <View style={styles.row}>
          <Text style={[styles.name, styles.rowText]}>Watch server prices</Text>
          <Switch
            accessibilityLabel="Watch server prices"
            value={on}
            onValueChange={use}
            trackColor={{ true: colors.up, false: colors.rule }}
            thumbColor="#ffffff"
          />
        </View>
        <TextInput
          accessibilityLabel="Server address"
          value={typed}
          onChangeText={setTyped}
          editable={!on}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          style={[styles.address, on && { color: colors.muted }]}
        />
      </View>
      <ServerStatus server={server} />
      <View style={styles.about}>
        <Text style={styles.paragraph}>
          Quotes and charts then come from a practice price server, so every phone connected to it sees the same market. Its
          prices are invented too.
        </Text>
        <Text style={styles.paragraph}>
          Your practice account stays in this phone's own market. It is paused while you watch server prices and carries on
          when you turn them off.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.sunken },
  title: { paddingVertical: 12, backgroundColor: colors.surface },
  groups: { paddingVertical: 14, gap: 14 },
  account: { padding: 14, gap: 4, alignItems: 'center', backgroundColor: colors.surface },
  group: { backgroundColor: colors.surface },
  spaced: { marginTop: 14 },
  row: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 5, paddingHorizontal: 16 },
  pressed: { backgroundColor: colors.sunken },
  rowText: { flex: 1 },
  name: { fontSize: 16, color: colors.ink },
  entry: { paddingVertical: 10, paddingHorizontal: 16, gap: 2, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.line },
  address: { height: 48, paddingHorizontal: 16, fontSize: 16, color: colors.ink, borderTopWidth: 1, borderTopColor: colors.line },
  about: { padding: 16, gap: 14 },
  paragraph: { fontSize: 15, lineHeight: 22, color: colors.ink },
});
