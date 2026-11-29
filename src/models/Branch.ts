import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';
import { defineModel } from './_model';

const branchSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    name: { type: String, required: true, trim: true },
    address: String,
    phone: String,
    isMain: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export type BranchDoc = InferSchemaType<typeof branchSchema> & { _id: mongoose.Types.ObjectId };
export const Branch: Model<BranchDoc> = defineModel<BranchDoc>('Branch', branchSchema);
