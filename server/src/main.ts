import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { createApi } from './api';
import { openLocal, openPostgres } from './database';
import { Feed } from './feed';

const port = Number(process.env.PORT ?? 8090);
const databaseUrl = process.env.DATABASE_URL;

function fail(reason: string, error: unknown): never {
  console.error(reason, error);
  process.exit(1);
}

const api = createApi();
// Taking the port first also keeps two copies from opening the same local folder.
await new Promise<void>((done) => {
  api.server.once('error', (error) => fail(`Could not listen on port ${port}:`, error));
  api.server.listen(port, done);
});

const localFolder = fileURLToPath(new URL('../data', import.meta.url));
if (!databaseUrl) mkdirSync(localFolder, { recursive: true });
const db = await (databaseUrl
  ? // Without its lock this copy may no longer be the only one, so it stops and the host starts it again.
    openPostgres(databaseUrl, (error) => fail('Lost the database connection:', error))
  : openLocal(localFolder)
).catch((error) => fail('Could not open the database:', error));

console.log(`Practice prices on port ${port}, saved in ${databaseUrl ? 'PostgreSQL' : localFolder}`);
await db.waitForLock();
const feed = await Feed.open(db);
api.start(feed, db);
const stopFeed = feed.run();
console.log('The market is running. Every price is invented.');

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  await api.close();
  await stopFeed();
  await db.close();
  process.exit(0);
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
