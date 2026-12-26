import { StyleSheet } from 'react-native';

export const colors = {
  ink: '#14181f',
  inkSoft: '#3a4350',
  muted: '#5a6472',
  line: '#e3e6eb',
  rule: '#aeb5c0',
  surface: '#ffffff',
  sunken: '#eff1f4',
  up: '#1463d8',
  down: '#c62f2f',
  selected: '#dfeafc',
  candleUp: '#17806d',
  average: '#b36a00',
  practice: '#ffd166',
};

export const signColor = (value: number) => (value < 0 ? colors.down : colors.up);

export const text = StyleSheet.create({
  title: { fontSize: 18, fontWeight: '700', color: colors.ink, textAlign: 'center' },
  body: { fontSize: 15, color: colors.ink, fontVariant: ['tabular-nums'] },
  strong: { fontSize: 15, fontWeight: '600', color: colors.ink, fontVariant: ['tabular-nums'] },
  small: { fontSize: 12, color: colors.muted, fontVariant: ['tabular-nums'] },
  detail: { fontSize: 13, color: colors.muted, fontVariant: ['tabular-nums'] },
});
