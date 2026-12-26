import Svg, { Path, Rect } from 'react-native-svg';

/** Every icon in the app, drawn for it on a 24-unit grid. */
const PATHS = {
  quotes: 'M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4',
  chart: 'M6 3v4M6 15v5M4 7h4v8H4zM17 4v5M17 17v3M15 9h4v8h-4z',
  trade: 'M3 17l6-6 4 4 8-9M15 6h6v6',
  history: 'M12 7v5l3 2M4 12a8 8 0 1 0 3-6.2M4 4v4h4',
  settings: 'M4 7h10M18 7h2M4 17h2M10 17h10M14 5v4M8 15v4',
  crosshair: 'M12 3v18M3 12h18M8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0',
  average: 'M3 16c4 0 4-9 8-9s4 7 10 3',
  oneTap: 'M2 6h20v12H2zM12 6v12M5 12h4M15 12h4M17 10v4',
  plus: 'M12 4v16M4 12h16',
  back: 'M15 4l-8 8 8 8',
  forward: 'M9 5l7 7-7 7',
  down: 'M6 9l6 6 6-6',
  account: 'M12 5v14M5 12h14',
  mailbox: 'M4 6h16v12H4zM4 8l8 6 8-6',
  news: 'M4 4h16v16H4zM8 9h8M8 14h8',
  calendar: 'M4 6h16v14H4zM4 11h16M8 3v5M16 3v5',
  messages: 'M3 5h18v11H11l-5 4v-4H3z',
  community: 'M9 11a3.5 3.5 0 1 0 0-7a3.5 3.5 0 0 0 0 7M3 20c0-7 12-7 12 0M17 11a2.5 2.5 0 1 0 0-5M18 15c2 0 3 2 3 5',
  password: 'M5 11h14v9H5zM8 11V8a4 4 0 0 1 8 0v3',
  language: 'M3 12h18M12 3c-6 5-6 13 0 18M12 3c6 5 6 13 0 18',
  journal: 'M4 6h16M4 12h16M4 18h9',
  about: 'M12 11v7M12 6v1',
} as const;

export type IconName = keyof typeof PATHS;

type Props = { name: IconName; size?: number; color: string; width?: number };

export function Icon({ name, size = 24, color, width = 1.8 }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d={PATHS[name]} stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function TileIcon({ name, tint }: { name: IconName; tint: string }) {
  return (
    <Svg width={28} height={28} viewBox="-6 -6 36 36" fill="none">
      <Rect x={-6} y={-6} width={36} height={36} rx={9} fill={tint} />
      <Path d={PATHS[name]} stroke="#ffffff" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
