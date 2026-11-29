/**
 * Local MongoDB for development, no install needed.
 * Single-node replica set (so transactions work), data kept in .data/mongo.
 *
 *   npm run db
 *
 * Then MONGODB_URI=mongodb://127.0.0.1:27017/carefellow?replicaSet=rs0 in .env.local.
 * Production uses Atlas or the VPS MongoDB instead.
 */
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

async function main(): Promise<void> {
  const dbPath = resolve(process.cwd(), '.data/mongo');
  mkdirSync(dbPath, { recursive: true });

  const replSet = await MongoMemoryReplSet.create({
    replSet: { name: 'rs0', count: 1, storageEngine: 'wiredTiger' },
    instanceOpts: [{ port: 27017, dbPath }],
  });

  console.log('MongoDB ready:', replSet.getUri('carefellow'));
  console.log('Data folder:', dbPath);
  console.log('Press Ctrl+C to stop.');

  const stop = async (): Promise<void> => {
    await replSet.stop({ doCleanup: false });
    process.exit(0);
  };
  process.on('SIGINT', () => void stop());
  process.on('SIGTERM', () => void stop());
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
