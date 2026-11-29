import 'server-only';
import mongoose, { type ClientSession } from 'mongoose';
import { connectDb } from './db';

let replicaSet: boolean | null = null;

/** Transactions need a replica set. A plain local `mongod` is standalone. */
async function supportsTransactions(): Promise<boolean> {
  if (replicaSet !== null) return replicaSet;
  const hello = await mongoose.connection.db!.admin().command({ hello: 1 });
  replicaSet = Boolean(hello.setName) || hello.msg === 'isdbgrid';
  if (!replicaSet) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('MongoDB must be a replica set in production (money changes need transactions).');
    }
    console.warn('[db] Standalone MongoDB: running WITHOUT transactions (development only). Use `npm run db` or a replica set.');
  }
  return replicaSet;
}

/**
 * Runs `fn` in a MongoDB transaction (retried on transient errors).
 * Money changes (token + ledger + khata) must all land or none.
 * On a standalone dev database `session` is undefined and nothing is atomic.
 */
export async function withTransaction<T>(fn: (session: ClientSession | undefined) => Promise<T>): Promise<T> {
  await connectDb();
  if (!(await supportsTransactions())) return fn(undefined);
  const session = await mongoose.startSession();
  try {
    let result: T | undefined;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result as T;
  } finally {
    await session.endSession();
  }
}
