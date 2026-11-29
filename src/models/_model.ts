import mongoose, { type Model } from 'mongoose';

/**
 * Registers a model once in production. In development the old model is dropped
 * first, so schema edits apply on hot reload without restarting the server
 * (the usual `mongoose.models.X ?? model()` keeps the stale schema).
 *
 * Typed loosely on purpose: passing generics through mongoose.model() here
 * makes TypeScript run out of memory. Callers give the document type.
 */
export function defineModel<T>(name: string, schema: mongoose.Schema<any>): Model<T> { // eslint-disable-line @typescript-eslint/no-explicit-any
  if (process.env.NODE_ENV !== 'production' && mongoose.models[name]) {
    mongoose.deleteModel(name);
  }
  const model: unknown = mongoose.models[name] ?? mongoose.model(name, schema);
  return model as Model<T>;
}
