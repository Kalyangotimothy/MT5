import { drawShocks, type Market, type Random, tickMarket } from '@practice-terminal/engine';

import type { Database } from './database';
import { createTables, deleteOldCandles, loadMarket, saveMarket } from './store';

export const TICK_MS = 1000;
const CLEAN_MS = 3_600_000;

/** The one running market: moves it, saves it, and tells listeners about it. */
export class Feed {
  onTick: (market: Market, now: number) => void = () => {};
  private savedAt: number;
  private cleanedAt = 0;
  private saving: Promise<void> | null = null;

  private constructor(
    private db: Database,
    public market: Market,
    private random: Random,
  ) {
    this.savedAt = Math.min(...Object.values(market).map((m) => m.updatedAt));
  }

  static async open(db: Database, now = Date.now(), random: Random = Math.random): Promise<Feed> {
    await createTables(db);
    return new Feed(db, await loadMarket(db, now, random), random);
  }

  /** One second of the market. The time the server was off does not count, so prices never jump. */
  tick(now: number): void {
    this.market = tickMarket(this.market, now, drawShocks(this.random), TICK_MS);
    this.onTick(this.market, now);
    // A slow save is not queued behind: the next one covers what it missed.
    if (!this.saving) void this.save(now);
  }

  save(now: number): Promise<void> {
    this.saving = this.write(now).finally(() => {
      this.saving = null;
    });
    return this.saving;
  }

  private async write(now: number): Promise<void> {
    try {
      await saveMarket(this.db, this.market, this.savedAt);
      this.savedAt = now;
      if (now - this.cleanedAt >= CLEAN_MS) {
        await deleteOldCandles(this.db, now);
        this.cleanedAt = now;
      }
    } catch (error) {
      console.error('Could not save the market, trying again on the next tick:', error);
    }
  }

  /** Starts the clock. The returned function stops it after a last save. */
  run(): () => Promise<void> {
    const timer = setInterval(() => this.tick(Date.now()), TICK_MS);
    return async () => {
      clearInterval(timer);
      await this.saving;
      await this.save(Date.now());
    };
  }
}
