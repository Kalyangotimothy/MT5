import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';

type Query = (text: string, values?: unknown[]) => Promise<{ rows: any[] }>;

export type Database = {
  /** For answering the app. */
  read: Query;
  /**
   * For the price engine. It uses the connection that holds the engine lock, so
   * a server that has lost the lock cannot write.
   */
  write: Query;
  /** Waits until no other server is running the price engine on this database. */
  waitForLock: () => Promise<void>;
  close: () => Promise<void>;
};

const ENGINE_LOCK = 5_170_001;

/** bigint columns as numbers. Every one here is a price or a time, far below 2^53. */
const types = {
  getTypeParser: ((oid: number, format?: 'text' | 'binary') =>
    oid === pg.types.builtins.INT8 ? Number : pg.types.getTypeParser(oid, format as 'text')) as typeof pg.types.getTypeParser,
};

/** `onLost` is called when the connection that holds the engine lock breaks. */
export async function openPostgres(connectionString: string, onLost: (error: Error) => void): Promise<Database> {
  const pool = new pg.Pool({ connectionString, types, max: 5 });
  // An idle connection that breaks is replaced on the next read.
  pool.on('error', (error) => console.error('A database connection was lost:', error.message));
  const engine = new pg.Client({ connectionString, types, keepAlive: true });
  let closing = false;
  engine.on('error', (error) => {
    if (!closing) onLost(error);
  });
  await engine.connect();
  return {
    read: (text, values) => pool.query(text, values),
    write: (text, values) => engine.query(text, values),
    waitForLock: async () => {
      await engine.query('select pg_advisory_lock($1)', [ENGINE_LOCK]);
    },
    close: async () => {
      closing = true;
      await Promise.all([pool.end(), engine.end()]);
    },
  };
}

/** PostgreSQL inside this process, for running the server without installing a database. No folder keeps it in memory. */
export async function openLocal(folder?: string): Promise<Database> {
  const db = await PGlite.create(folder);
  const query: Query = (text, values) => db.query(text, values);
  return { read: query, write: query, waitForLock: async () => {}, close: () => db.close() };
}
