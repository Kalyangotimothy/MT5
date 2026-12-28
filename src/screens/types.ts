import type { Action, Terminal } from '../state/terminal';
import type { SheetOption } from '../ui/parts';

export type SheetContent = { title: string; options: SheetOption[] };

export type ScreenProps = {
  terminal: Terminal;
  dispatch: (action: Action) => void;
  symbol: string;
  setSymbol: (symbol: string) => void;
  /** Hundredths of a lot for the next order, shared by the chart and the order page. */
  volume: number;
  changeVolume: (by: number) => void;
  openChart: (symbol: string) => void;
  openOrder: (symbol?: string) => void;
  showSheet: (sheet: SheetContent | null) => void;
  notify: (message: string) => void;
};
