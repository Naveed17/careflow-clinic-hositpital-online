import mongoose, { Schema, type Model } from 'mongoose';
import { defineModel } from './_model';

/**
 * Cashier shift (handover 6.12). Every ledger row taken while it is open carries
 * its id. On close: expected = float + cash in − cash out; counted is typed in;
 * any difference needs a note and approval by owner/manager/accountant (not self).
 */
const cashShiftSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    shiftNumber: { type: Number, required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    userName: String,
    status: { type: String, enum: ['open', 'closed'], default: 'open' },
    openedAt: { type: Date, default: Date.now },
    openingFloat: { type: Number, default: 0, min: 0 },
    closedAt: Date,
    expectedCash: Number,
    countedCash: Number,
    difference: Number, // counted − expected (negative = short)
    closeNote: String,
    /** Totals frozen at close (Z report). */
    totals: {
      cashIn: Number,
      cashOut: Number,
      byMethod: [{ method: String, in: Number, out: Number, _id: false }],
      byCategory: [{ category: String, in: Number, out: Number, _id: false }],
      entries: Number,
    },
    approval: {
      status: { type: String, enum: ['not_needed', 'pending', 'approved'], default: 'not_needed' },
      by: { type: Schema.Types.ObjectId, ref: 'User' },
      byName: String,
      at: Date,
      note: String,
    },
  },
  { timestamps: true },
);
cashShiftSchema.index({ businessId: 1, branchId: 1, openedAt: -1 });
cashShiftSchema.index({ businessId: 1, userId: 1, status: 1 });
cashShiftSchema.index({ businessId: 1, shiftNumber: 1 }, { unique: true });

export interface ShiftTotals {
  cashIn: number;
  cashOut: number;
  byMethod: { method: string; in: number; out: number }[];
  byCategory: { category: string; in: number; out: number }[];
  entries: number;
}
export interface CashShiftDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  branchId: mongoose.Types.ObjectId;
  shiftNumber: number;
  userId: mongoose.Types.ObjectId;
  userName?: string;
  status: 'open' | 'closed';
  openedAt: Date;
  openingFloat: number;
  closedAt?: Date;
  expectedCash?: number;
  countedCash?: number;
  difference?: number;
  closeNote?: string;
  totals?: ShiftTotals;
  approval: { status: 'not_needed' | 'pending' | 'approved'; by?: mongoose.Types.ObjectId; byName?: string; at?: Date; note?: string };
  createdAt: Date;
}
export const CashShift: Model<CashShiftDoc> = defineModel<CashShiftDoc>('CashShift', cashShiftSchema);
