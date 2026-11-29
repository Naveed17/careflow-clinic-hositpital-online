import mongoose, { Schema, type Model } from 'mongoose';
import { defineModel } from './_model';

/** Pakistan regions for govt card cover (handover 6.2). */
export const GOVT_CARD_REGIONS = ['punjab', 'kpk', 'sindh', 'balochistan', 'islamabad', 'gb', 'ajk'] as const;
export type GovtCardRegion = (typeof GOVT_CARD_REGIONS)[number];

const departmentSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    name: { type: String, required: true, trim: true },
    govtCard: {
      enabled: { type: Boolean, default: false },
      /** Empty = all Pakistan. */
      regions: { type: [String], enum: GOVT_CARD_REGIONS, default: [] },
    },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);
departmentSchema.index({ businessId: 1, name: 1 }, { unique: true });

export interface DepartmentDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  name: string;
  govtCard: { enabled: boolean; regions: GovtCardRegion[] };
  isActive: boolean;
}
export const Department: Model<DepartmentDoc> = defineModel<DepartmentDoc>('Department', departmentSchema);
