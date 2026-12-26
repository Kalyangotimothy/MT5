import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { openingPrice, PENDING_TYPES, type PendingType, type Side } from '../engine/account';
import { formatPrice, formatVolume, parsePrice } from '../engine/format';
import { instrument, pointSize, SYMBOLS } from '../engine/instruments';
import { Icon } from '../ui/Icon';
import { Button, IconButton } from '../ui/parts';
import { colors, text } from '../ui/theme';
import type { ScreenProps } from './types';

type Field = 'price' | 'sl' | 'tp' | 'deviation';
const EMPTY: Record<Field, string> = { price: '', sl: '', tp: '', deviation: '10' };
const VOLUME_STEPS = [-0.1, -0.01, 0.01, 0.1];
/** Points added or removed by one press of a price stepper. */
const PRICE_STEP = 10;

type Props = ScreenProps & { onBack: () => void; onDone: () => void };

export function Order(props: Props) {
  const { terminal, dispatch, symbol, setSymbol, volume, changeVolume, showSheet, onBack, onDone } = props;
  const { market, outcome } = terminal;
  const [type, setType] = useState<'Market' | PendingType>('Market');
  const [fields, setFields] = useState(EMPTY);
  const [error, setError] = useState('');

  // Leaves the page once the order went through, or shows why it didn't.
  const seen = useRef(outcome.id);
  useEffect(() => {
    if (outcome.id === seen.current) return;
    seen.current = outcome.id;
    if (outcome.error) setError(outcome.error);
    else onDone();
  }, [outcome, onDone]);

  const { bid, direction } = market[symbol];
  const ask = openingPrice(market, symbol, 'buy');

  const change = (field: Field, value: string) => {
    setFields((f) => ({ ...f, [field]: value }));
    setError('');
  };
  const step = (field: Field, by: 1 | -1) => {
    if (field === 'deviation') return change(field, String(Math.max(0, (parseInt(fields.deviation, 10) || 0) + by)));
    const now = parsePrice(fields[field]);
    const from = now && now > 0 ? now : bid;
    change(field, formatPrice(symbol, Math.max(pointSize(symbol), from + by * PRICE_STEP * pointSize(symbol))));
  };

  const levels = () => {
    const sl = parsePrice(fields.sl);
    const tp = parsePrice(fields.tp);
    if (Number.isNaN(sl) || Number.isNaN(tp)) {
      setError('S/L and T/P must be numbers.');
      return null;
    }
    return { sl, tp };
  };
  const trade = (side: Side) => {
    const set = levels();
    if (!set) return;
    const request = {
      symbol,
      side,
      volume,
      ...set,
      seenPrice: openingPrice(market, symbol, side),
      deviation: parseInt(fields.deviation, 10) || 0,
    };
    dispatch({ type: 'open', now: Date.now(), request });
  };
  const place = () => {
    const set = levels();
    if (!set || type === 'Market') return;
    dispatch({ type: 'place', now: Date.now(), request: { symbol, type, volume, price: parsePrice(fields.price) ?? 0, ...set } });
  };

  const chooseSymbol = () =>
    showSheet({
      title: 'Symbol',
      options: SYMBOLS.map((s) => ({
        label: s,
        selected: s === symbol,
        onPress: () => {
          setSymbol(s);
          setFields((f) => ({ ...EMPTY, deviation: f.deviation }));
          setError('');
          showSheet(null);
        },
      })),
    });
  const chooseType = () =>
    showSheet({
      title: 'Order type',
      options: (['Market', ...PENDING_TYPES] as const).map((t) => ({
        label: t === 'Market' ? 'Instant execution' : t,
        selected: t === type,
        onPress: () => {
          setType(t);
          setError('');
          showSheet(null);
        },
      })),
    });

  const rows: { field: Field; name: string; color: string }[] = [
    ...(type === 'Market' ? [] : [{ field: 'price' as const, name: 'Price', color: colors.ink }]),
    { field: 'sl', name: 'Stop Loss', color: colors.down },
    { field: 'tp', name: 'Take Profit', color: '#1f7a3d' },
    ...(type === 'Market' ? [{ field: 'deviation' as const, name: 'Deviation', color: colors.ink }] : []),
  ];
  const priceColor = direction > 0 ? colors.up : colors.down;

  return (
    <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.header}>
        <IconButton icon="back" label="Back" onPress={onBack} color={colors.ink} />
        <Pressable accessibilityRole="button" accessibilityLabel={`${symbol}, change symbol`} onPress={chooseSymbol} style={styles.symbol}>
          <View style={styles.symbolRow}>
            <Text style={text.title}>{symbol}</Text>
            <Icon name="down" size={18} color={colors.ink} />
          </View>
          <Text style={text.detail}>{instrument(symbol).name}</Text>
        </Pressable>
        <View style={styles.headerSpace} />
      </View>

      <ScrollView keyboardShouldPersistTaps="handled">
        <View style={styles.form}>
          <Pressable accessibilityRole="button" accessibilityLabel="Order type" onPress={chooseType} style={styles.type}>
            <Text style={styles.label}>{type === 'Market' ? 'Instant execution' : type}</Text>
            <Icon name="down" size={18} color={colors.muted} />
          </Pressable>
          <View style={styles.volumeRow}>
            {VOLUME_STEPS.slice(0, 2).map((by) => (
              <VolumeStep key={by} by={by} onPress={changeVolume} />
            ))}
            <Text accessibilityLabel={`Volume ${formatVolume(volume)}`} style={styles.volume}>
              {formatVolume(volume)}
            </Text>
            {VOLUME_STEPS.slice(2).map((by) => (
              <VolumeStep key={by} by={by} onPress={changeVolume} />
            ))}
          </View>
          {rows.map(({ field, name, color }) => (
            <View key={field} style={styles.level}>
              <Text style={[styles.label, styles.levelName]}>{name}</Text>
              <Stepper sign="−" label={`Lower ${name}`} onPress={() => step(field, -1)} />
              <TextInput
                accessibilityLabel={name}
                placeholder="Not set"
                placeholderTextColor={colors.muted}
                keyboardType={field === 'deviation' ? 'number-pad' : 'decimal-pad'}
                value={fields[field]}
                onChangeText={(value) => change(field, value)}
                style={[styles.input, { color }]}
              />
              <Stepper sign="+" label={`Raise ${name}`} onPress={() => step(field, 1)} />
            </View>
          ))}
        </View>

        <View style={styles.prices}>
          <Text style={[styles.price, { color: priceColor }]}>{formatPrice(symbol, bid)}</Text>
          <Text style={[styles.price, { color: priceColor }]}>{formatPrice(symbol, ask)}</Text>
        </View>
        <View style={styles.actions}>
          {type === 'Market' ? (
            <>
              <Button label="Sell" kind="sell" onPress={() => trade('sell')} />
              <Button label="Buy" kind="buy" onPress={() => trade('buy')} />
            </>
          ) : (
            <Button label="Place" kind="buy" onPress={place} />
          )}
        </View>
        {error !== '' && (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        )}
        <Text style={styles.note}>Practice only. Orders fill at invented prices and stay on this phone.</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function VolumeStep({ by, onPress }: { by: number; onPress: (by: number) => void }) {
  const label = `${by < 0 ? '−' : '+'}${Math.abs(by)}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label} lots`}
      onPress={() => onPress(by)}
      style={({ pressed }) => [styles.volumeStep, pressed && styles.pressed]}
    >
      <Text style={styles.stepText}>{label}</Text>
    </Pressable>
  );
}

function Stepper({ sign, label, onPress }: { sign: string; label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.stepper, pressed && styles.pressed]}
    >
      <Text style={styles.stepperText}>{sign}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.sunken },
  header: { flexDirection: 'row', alignItems: 'center', padding: 8 },
  headerSpace: { width: 44 },
  symbol: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  symbolRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  form: { paddingHorizontal: 16, backgroundColor: colors.surface },
  type: { height: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { fontSize: 16, color: colors.ink },
  volumeRow: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.line, paddingVertical: 6 },
  volumeStep: { flex: 1, height: 46, alignItems: 'center', justifyContent: 'center' },
  volume: { flex: 1, fontSize: 20, fontWeight: '700', color: colors.ink, textAlign: 'center', fontVariant: ['tabular-nums'] },
  stepText: { fontSize: 16, color: colors.up },
  pressed: { opacity: 0.5 },
  level: { height: 50, flexDirection: 'row', alignItems: 'center' },
  levelName: { flex: 1 },
  input: { width: 112, height: 44, padding: 0, fontSize: 16, textAlign: 'center', fontVariant: ['tabular-nums'] },
  stepper: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  stepperText: { fontSize: 24, color: colors.up },
  prices: { flexDirection: 'row', paddingVertical: 12 },
  price: { flex: 1, fontSize: 28, fontWeight: '700', textAlign: 'center', fontVariant: ['tabular-nums'] },
  actions: { flexDirection: 'row' },
  error: { paddingTop: 14, paddingHorizontal: 16, fontSize: 15, color: '#a82020' },
  note: { padding: 16, fontSize: 13, lineHeight: 19, color: colors.muted },
});
