import mongoose, { Schema, type Model } from 'mongoose';
import { defineModel } from './_model';

/**
 * Supplier (distributor). `balance` = what we owe them. Changed ONLY by
 * purchases, payments, returns and adjustments (handover 8, rule 12); every change has a ledger row.
 */
const supplierSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    name: { type: String, required: true, trim: true },
    company: String,
    phone: String,
    address: String,
    notes: String,
    email: String,
    contactPerson: String,
    /** Days we get to pay a bill; 0 = cash. Used for the overdue amount. */
    creditDays: { type: Number, default: 0 },
    balance: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);
supplierSchema.index({ businessId: 1, name: 1 }, { unique: true });

const supplierTxSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch' },
    supplierId: { type: Schema.Types.ObjectId, ref: 'Supplier', required: true },
    kind: { type: String, enum: ['purchase', 'payment', 'purchase_edit', 'opening', 'return', 'adjustment'], required: true },
    /** + increases what we owe, − decreases it. */
    amount: { type: Number, required: true },
    balanceAfter: { type: Number, required: true },
    method: String,
    ref: { model: String, id: Schema.Types.ObjectId, label: String },
    note: String,
    userId: { type: Schema.Types.ObjectId, ref: 'User' },
    userName: String,
    at: { type: Date, default: Date.now },
  },
  { timestamps: true },
);
supplierTxSchema.index({ businessId: 1, supplierId: 1, at: -1 });

export interface SupplierDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  name: string;
  company?: string;
  phone?: string;
  address?: string;
  notes?: string;
  email?: string;
  contactPerson?: string;
  creditDays?: number;
  balance: number;
  isActive: boolean;
}
export interface SupplierTxDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  branchId?: mongoose.Types.ObjectId;
  supplierId: mongoose.Types.ObjectId;
  kind: 'purchase' | 'payment' | 'purchase_edit' | 'opening' | 'return' | 'adjustment';
  amount: number;
  balanceAfter: number;
  method?: string;
  ref?: { model?: string; id?: mongoose.Types.ObjectId; label?: string };
  note?: string;
  userId?: mongoose.Types.ObjectId;
  userName?: string;
  at: Date;
}
export const Supplier: Model<SupplierDoc> = defineModel<SupplierDoc>('Supplier', supplierSchema);
export const SupplierTx: Model<SupplierTxDoc> = defineModel<SupplierTxDoc>('SupplierTx', supplierTxSchema);
