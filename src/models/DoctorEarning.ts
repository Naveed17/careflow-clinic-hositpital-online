import mongoose, { Schema, type Model } from 'mongoose';
import { COMMISSION_CATEGORIES, type CommissionCategory } from '@/lib/commission';
import { PAYMENT_METHODS } from '@/lib/money';
import { defineModel } from './_model';

/**
 * Commission lines (append-only deltas). Each charge line has one key
 * (sourceType + sourceId + lineId); the sum of its rows is the doctor's share.
 * A refund adds a negative row at the original rate, so paid rows never change.
 */
const earningSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch' },
    doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true },
    doctorName: String,
    category: { type: String, enum: COMMISSION_CATEGORIES, required: true },
    sourceType: { type: String, enum: ['token', 'admission'], required: true },
    sourceId: { type: Schema.Types.ObjectId, required: true },
    lineId: { type: Schema.Types.ObjectId, required: true },
    sourceLabel: String, // "Token 12 · 2026-11-29" / "ADM-0003"
    patientName: String,
    lineLabel: String,
    linePrice: Number,
    ruleType: { type: String, enum: ['percent', 'fixed'] },
    ruleValue: Number,
    amount: { type: Number, required: true }, // may be negative (reversal)
    status: { type: String, enum: ['pending', 'payable', 'paid'], required: true },
    payoutId: { type: Schema.Types.ObjectId, ref: 'DoctorPayout' },
    date: { type: String, required: true }, // PKT day
    note: String,
  },
  { timestamps: true },
);
earningSchema.index({ businessId: 1, doctorId: 1, status: 1 });
earningSchema.index({ businessId: 1, sourceType: 1, sourceId: 1 });

export interface DoctorEarningDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  branchId?: mongoose.Types.ObjectId;
  doctorId: mongoose.Types.ObjectId;
  doctorName?: string;
  category: CommissionCategory;
  sourceType: 'token' | 'admission';
  sourceId: mongoose.Types.ObjectId;
  lineId: mongoose.Types.ObjectId;
  sourceLabel?: string;
  patientName?: string;
  lineLabel?: string;
  linePrice?: number;
  ruleType?: 'percent' | 'fixed';
  ruleValue?: number;
  amount: number;
  status: 'pending' | 'payable' | 'paid';
  payoutId?: mongoose.Types.ObjectId;
  date: string;
  note?: string;
  createdAt: Date;
}
export const DoctorEarning: Model<DoctorEarningDoc> = defineModel<DoctorEarningDoc>('DoctorEarning', earningSchema);

const payoutSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch' },
    number: { type: Number, required: true },
    voucher: { type: String, required: true }, // DP-0001
    doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true },
    doctorName: String,
    amount: { type: Number, required: true, min: 1 },
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    reference: String, // cheque / transaction no.
    note: String,
    lineCount: Number,
    byId: Schema.Types.ObjectId,
    byName: String,
  },
  { timestamps: true },
);
payoutSchema.index({ businessId: 1, doctorId: 1, createdAt: -1 });

export interface DoctorPayoutDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  branchId?: mongoose.Types.ObjectId;
  number: number;
  voucher: string;
  doctorId: mongoose.Types.ObjectId;
  doctorName?: string;
  amount: number;
  method: string;
  reference?: string;
  note?: string;
  lineCount?: number;
  byName?: string;
  createdAt: Date;
}
export const DoctorPayout: Model<DoctorPayoutDoc> = defineModel<DoctorPayoutDoc>('DoctorPayout', payoutSchema);
