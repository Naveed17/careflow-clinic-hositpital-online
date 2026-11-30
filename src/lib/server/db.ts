import 'server-only';
import mongoose from 'mongoose';

const globalForMongo = globalThis as unknown as {
  mongoosePromise?: Promise<typeof mongoose>;
};

/** One shared connection per server process (survives Next dev hot reloads). */
export async function connectDb(): Promise<typeof mongoose> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set. Copy .env.example to .env.local.');
  if (!globalForMongo.mongoosePromise) {
    mongoose.set('strictQuery', true);
    globalForMongo.mongoosePromise = mongoose.connect(uri, { maxPoolSize: 20, serverSelectionTimeoutMS: 10_000 }).catch((err) => {
      globalForMongo.mongoosePromise = undefined;
      throw err;
    });
  }
  return globalForMongo.mongoosePromise;
}
