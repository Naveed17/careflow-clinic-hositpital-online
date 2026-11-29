import mongoose, { Schema, type Model } from 'mongoose';
import { defineModel } from './_model';

/** Atomic counters for MR, token, ADM, ER, invoice... numbers. */
const counterSchema = new Schema({
  businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
  key: { type: String, required: true },
  value: { type: Number, required: true },
});
counterSchema.index({ businessId: 1, key: 1 }, { unique: true });

export interface CounterDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  key: string;
  value: number;
}
export const Counter: Model<CounterDoc> = defineModel<CounterDoc>('Counter', counterSchema);
