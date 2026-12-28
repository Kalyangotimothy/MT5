import { formatClock } from '@practice-terminal/engine';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { ServerMarket } from '../state/serverMarket';
import { Icon, type IconName } from './Icon';
import { colors, text } from './theme';

/** Always on screen, above every page, sheet and notice. */
export function PracticeBanner() {
  const { top } = useSafeAreaInsets();
  return (
    <View style={[styles.banner, { paddingTop: top + 5 }]} accessibilityRole="header">
      <Text style={styles.bannerText}>
        <Text style={styles.bannerStrong}>PRACTICE</Text> · invented prices, no real money
      </Text>
    </View>
  );
}

type IconButtonProps = {
  icon: IconName;
  label: string;
  onPress: () => void;
  /** Leave out for a plain button; set for one that switches on and off. */
  on?: boolean;
  color?: string;
};
export function IconButton({ icon, label, onPress, on, color = colors.inkSoft }: IconButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={on === undefined ? undefined : { selected: on }}
      onPress={onPress}
      style={({ pressed }) => [styles.iconButton, on && styles.on, pressed && styles.pressed]}
    >
      <Icon name={icon} color={color} />
    </Pressable>
  );
}

type ButtonProps = { label: string; onPress: () => void; kind?: 'dark' | 'outline' | 'buy' | 'sell' | 'danger' };
export function Button({ label, onPress, kind = 'dark' }: ButtonProps) {
  const plain = kind === 'outline';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.button, styles[kind], pressed && styles.pressed]}
    >
      <Text style={[styles.buttonText, plain && { color: colors.ink }]}>{label}</Text>
    </Pressable>
  );
}

export function PageHeader({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <View style={styles.header}>
      <IconButton icon="back" label="Back" onPress={onBack} color={colors.ink} />
      <Text accessibilityRole="header" style={[text.title, styles.headerTitle]}>
        {title}
      </Text>
      <View style={styles.headerSpace} />
    </View>
  );
}

/** Says where the prices on the page come from while the app watches a server. */
export function ServerStatus({ server }: { server: ServerMarket | null }) {
  if (!server) return null;
  const { status, market, updatedAt } = server;
  const offline = market ? `Offline since ${formatClock(updatedAt)}. Trying again.` : "Can't reach the price server. Trying again.";
  return (
    <Text accessibilityLiveRegion="polite" style={[styles.status, status === 'offline' && styles.statusOffline]}>
      {status === 'live' ? 'Invented prices from the server' : status === 'connecting' ? 'Connecting to the price server' : offline}
    </Text>
  );
}

export function SummaryRow({ name, value }: { name: string; value: string }) {
  return (
    <View style={styles.summaryRow} accessible accessibilityLabel={`${name}: ${value}`}>
      <Text style={text.body}>{name}</Text>
      <Text style={text.strong}>{value}</Text>
    </View>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <Text style={styles.empty}>{children}</Text>;
}

export type SheetOption = { label: string; onPress: () => void; selected?: boolean; danger?: boolean };
type SheetProps = { title: string; options: SheetOption[]; onClose: () => void };
/** An action sheet inside the page area, so the practice banner stays visible above it. */
export function Sheet({ title, options, onClose }: SheetProps) {
  return (
    <View style={styles.sheetArea} accessibilityViewIsModal>
      <Pressable
        style={styles.backdrop}
        onPress={onClose}
        accessibilityElementsHidden
        importantForAccessibility="no"
        focusable={false}
      />
      <View style={styles.sheet}>
        <Text style={styles.sheetTitle}>{title}</Text>
        {options.map((o) => (
          <Pressable
            key={o.label}
            accessibilityRole="button"
            accessibilityState={{ selected: !!o.selected }}
            onPress={o.onPress}
            style={({ pressed }) => [styles.sheetOption, o.selected && styles.on, pressed && styles.pressed]}
          >
            <Text style={[styles.sheetText, o.danger && { color: colors.down }]}>{o.label}</Text>
          </Pressable>
        ))}
      </View>
      <Pressable accessibilityRole="button" onPress={onClose} style={[styles.sheet, styles.cancel]}>
        <Text style={[styles.sheetText, styles.bannerStrong]}>Cancel</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { backgroundColor: colors.practice, paddingBottom: 5, paddingHorizontal: 12 },
  bannerText: { color: colors.ink, fontSize: 12, textAlign: 'center' },
  bannerStrong: { fontWeight: '700' },
  iconButton: { width: 44, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  on: { backgroundColor: colors.selected },
  pressed: { opacity: 0.6 },
  button: { flex: 1, height: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: '#ffffff', fontSize: 16, fontWeight: '600' },
  dark: { backgroundColor: colors.ink },
  outline: { borderWidth: 1, borderColor: colors.rule },
  buy: { backgroundColor: colors.up, borderRadius: 0 },
  sell: { backgroundColor: colors.down, borderRadius: 0 },
  danger: { backgroundColor: colors.down },
  header: { flexDirection: 'row', alignItems: 'center', padding: 8, backgroundColor: colors.surface },
  headerTitle: { flex: 1 },
  headerSpace: { width: 44 },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  status: { paddingVertical: 7, paddingHorizontal: 16, fontSize: 13, color: colors.muted, backgroundColor: colors.sunken },
  statusOffline: { color: colors.down, fontWeight: '600' },
  empty: { padding: 20, fontSize: 15, lineHeight: 21, color: colors.muted },
  sheetArea: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end', padding: 12, paddingBottom: 28, gap: 8 },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(20, 24, 31, 0.45)' },
  sheet: { backgroundColor: colors.surface, borderRadius: 16, overflow: 'hidden' },
  sheetTitle: { padding: 14, fontSize: 14, lineHeight: 19, color: colors.muted, textAlign: 'center' },
  sheetOption: { height: 50, justifyContent: 'center', borderTopWidth: 1, borderTopColor: colors.line },
  sheetText: { fontSize: 17, color: colors.up, textAlign: 'center' },
  cancel: { height: 52, justifyContent: 'center' },
});
