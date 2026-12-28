import { MAX_VOLUME, MIN_VOLUME, SYMBOLS, type Timeframe } from '@practice-terminal/engine';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { Chart } from './src/screens/Chart';
import { History } from './src/screens/History';
import { Order } from './src/screens/Order';
import { Quotes } from './src/screens/Quotes';
import { Settings, type SettingsPage } from './src/screens/Settings';
import { Trade } from './src/screens/Trade';
import type { ScreenProps, SheetContent } from './src/screens/types';
import { useServerMarket } from './src/state/serverMarket';
import { PAUSED, type Saved } from './src/state/terminal';
import { useSaved, useTerminal } from './src/state/useTerminal';
import { Icon, type IconName } from './src/ui/Icon';
import { PracticeBanner, Sheet } from './src/ui/parts';
import { colors } from './src/ui/theme';

const TABS = ['Quotes', 'Chart', 'Trade', 'History', 'Settings'] as const;
type Tab = (typeof TABS)[number];
const NOTICE_MS = 2500;

export default function App() {
  const saved = useSaved();
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <View style={styles.app}>
        <PracticeBanner />
        {saved !== undefined && <TerminalApp saved={saved} />}
      </View>
    </SafeAreaProvider>
  );
}

function TerminalApp({ saved }: { saved: Saved | null }) {
  const [terminal, dispatch] = useTerminal(saved);
  const { bottom } = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>('Quotes');
  const [ordering, setOrdering] = useState(false);
  const [settingsPage, setSettingsPage] = useState<SettingsPage>('main');
  const [sheet, setSheet] = useState<SheetContent | null>(null);
  const [notice, setNotice] = useState({ text: '' });
  const [symbol, setSymbol] = useState(SYMBOLS[0]);
  const [timeframe, setTimeframe] = useState<Timeframe>('H1');
  const [volume, setVolume] = useState(10);

  const watching = terminal.server.on;
  const serverMarket = useServerMarket(watching ? terminal.server.address : null, symbol, timeframe);

  const notify = useCallback((text: string) => setNotice({ text }), []);
  useEffect(() => {
    if (!notice.text) return;
    const timer = setTimeout(() => setNotice({ text: '' }), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  // The order page shows its own errors, next to its buttons.
  const { outcome } = terminal;
  useEffect(() => {
    if (outcome.message) notify(outcome.message);
    else if (outcome.error && !ordering) notify(outcome.error);
    // Only a new outcome should show a notice, not opening or closing the order page.
  }, [outcome, notify]);

  const go = (next: Tab) => {
    setSheet(null);
    setOrdering(false);
    setSettingsPage('main');
    setTab(next);
  };
  const orderDone = useCallback(() => {
    setOrdering(false);
    setTab('Trade');
  }, []);

  // Android's back button: close what is on top, then return to Quotes, then leave.
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (sheet) setSheet(null);
      else if (ordering) setOrdering(false);
      else if (settingsPage !== 'main') setSettingsPage('main');
      else if (tab !== 'Quotes') setTab('Quotes');
      else return false;
      return true;
    });
    return () => subscription.remove();
  }, [sheet, ordering, settingsPage, tab]);

  const props: ScreenProps = {
    terminal,
    shown: watching ? serverMarket.market : terminal.market,
    server: watching ? serverMarket : null,
    dispatch,
    symbol,
    setSymbol,
    volume,
    changeVolume: (by) => setVolume((v) => Math.min(MAX_VOLUME, Math.max(MIN_VOLUME, v + by))),
    openChart: (s) => {
      setSymbol(s);
      go('Chart');
    },
    openOrder: (s) => {
      if (s) setSymbol(s);
      setSheet(null);
      if (watching) notify(PAUSED);
      else setOrdering(true);
    },
    showSheet: setSheet,
    notify,
  };

  return (
    <View style={styles.content}>
      <View style={styles.content}>
        {ordering ? (
          <Order {...props} onBack={() => setOrdering(false)} onDone={orderDone} />
        ) : (
          <>
            {tab === 'Quotes' && <Quotes {...props} />}
            {tab === 'Chart' && <Chart {...props} timeframe={timeframe} setTimeframe={setTimeframe} />}
            {tab === 'Trade' && <Trade {...props} />}
            {tab === 'History' && <History {...props} />}
            {tab === 'Settings' && <Settings {...props} page={settingsPage} setPage={setSettingsPage} />}
          </>
        )}
        {notice.text !== '' && (
          <View pointerEvents="none" style={styles.notice} accessibilityLiveRegion="polite">
            <Text style={styles.noticeText}>{notice.text}</Text>
          </View>
        )}
      </View>
      {!ordering && (
        <View style={[styles.tabs, { paddingBottom: Math.max(bottom, 6) }]}>
          {TABS.map((t) => {
            const color = t === tab ? colors.up : colors.muted;
            return (
              <Pressable
                key={t}
                accessibilityRole="tab"
                accessibilityLabel={t}
                accessibilityState={{ selected: t === tab }}
                onPress={() => go(t)}
                style={styles.tab}
              >
                <Icon name={t.toLowerCase() as IconName} color={color} />
                <Text style={[styles.tabText, { color }]}>{t}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
      {sheet && <Sheet {...sheet} onClose={() => setSheet(null)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: colors.surface },
  content: { flex: 1 },
  tabs: { flexDirection: 'row', paddingTop: 4, borderTopWidth: 1, borderTopColor: '#d5d9e0', backgroundColor: colors.surface },
  tab: { flex: 1, height: 52, alignItems: 'center', justifyContent: 'center', gap: 3 },
  tabText: { fontSize: 12, fontWeight: '600' },
  notice: { position: 'absolute', left: 16, right: 16, bottom: 14, padding: 13, borderRadius: 12, backgroundColor: colors.ink },
  noticeText: { fontSize: 15, color: '#ffffff', textAlign: 'center' },
});
