import mongoose, { Schema, type Model } from 'mongoose';
import { defineModel } from './_model';
import { BED_STATUSES, type BedStatus } from '@/lib/ipd';

/** Ward: daily or hourly rate. An Emergency ward's beds are the ER bays (handover 6.7). */
const wardSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    name: { type: String, required: true, trim: true },
    rateType: { type: String, enum: ['daily', 'hourly'], default: 'daily' },
    rate: { type: Number, required: true, min: 0 },
    isEmergency: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);
wardSchema.index({ businessId: 1, branchId: 1, name: 1 }, { unique: true });

const bedSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    wardId: { type: Schema.Types.ObjectId, ref: 'Ward', required: true },
    name: { type: String, required: true, trim: true }, // Bed 1 / Bay 2
    status: { type: String, enum: BED_STATUSES, default: 'available' },
    admissionId: { type: Schema.Types.ObjectId, ref: 'Admission' },
    reservedFor: { name: String, reason: String, at: Date },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);
bedSchema.index({ businessId: 1, wardId: 1, name: 1 }, { unique: true });

export interface WardDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  branchId: mongoose.Types.ObjectId;
  name: string;
  rateType: 'daily' | 'hourly';
  rate: number;
  isEmergency: boolean;
  isActive: boolean;
}
export interface BedDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  branchId: mongoose.Types.ObjectId;
  wardId: mongoose.Types.ObjectId;
  name: string;
  status: BedStatus;
  admissionId?: mongoose.Types.ObjectId;
  reservedFor?: { name?: string; reason?: string; at?: Date };
  isActive: boolean;
}
export const Ward: Model<WardDoc> = defineModel<WardDoc>('Ward', wardSchema);
export const Bed: Model<BedDoc> = defineModel<BedDoc>('Bed', bedSchema);
