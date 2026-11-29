import mongoose, { Schema, type Model } from 'mongoose';
import { defineModel } from './_model';
import { PAYMENT_METHODS } from '@/lib/money';

export const CASH_CATEGORIES = ['opd', 'lab', 'ipd', 'er', 'pharmacy', 'walkin', 'credit', 'expense', 'payout', 'other'] as const;
export type CashCategory = (typeof CASH_CATEGORIES)[number];

/**
 * The money ledger: one record per money movement (handover 3.4).
 * Reports read this collection, not the source documents (handover 11.6).
 * A refund is its own row with direction "out". Old rows are never edited.
 */
const cashTransactionSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    shiftId: { type: Schema.Types.ObjectId, ref: 'CashShift' },
    direction: { type: String, enum: ['in', 'out'], required: true },
    amount: { type: Number, required: true, min: 0 },
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    category: { type: String, enum: CASH_CATEGORIES, required: true },
    kind: { type: String, required: true }, // e.g. opd_fee, opd_refund, deposit
    source: {
      model: String, // Token, Admission, Sale...
      id: Schema.Types.ObjectId,
      label: String, // Token #12, ADM-0001
    },
    patientId: { type: Schema.Types.ObjectId, ref: 'Patient' },
    doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor' },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department' },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    note: String,
    at: { type: Date, default: Date.now },
  },
  { timestamps: true },
);
cashTransactionSchema.index({ businessId: 1, branchId: 1, at: -1 });
cashTransactionSchema.index({ businessId: 1, 'source.model': 1, 'source.id': 1 });
cashTransactionSchema.index({ shiftId: 1 });

export interface CashTransactionDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  branchId: mongoose.Types.ObjectId;
  shiftId?: mongoose.Types.ObjectId;
  direction: 'in' | 'out';
  amount: number;
  method: string;
  category: CashCategory;
  kind: string;
  source?: { model?: string; id?: mongoose.Types.ObjectId; label?: string };
  patientId?: mongoose.Types.ObjectId;
  doctorId?: mongoose.Types.ObjectId;
  departmentId?: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  note?: string;
  at: Date;
}
export const CashTransaction: Model<CashTransactionDoc> = defineModel<CashTransactionDoc>('CashTransaction', cashTransactionSchema);
