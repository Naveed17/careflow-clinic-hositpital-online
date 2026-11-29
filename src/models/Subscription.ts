import mongoose, { Schema, type Model } from 'mongoose';
import { defineModel } from './_model';

/**
 * Super-admin billing (handover 6.19). `SubscriptionInvoice` is the two-step
 * invoice (due → paid / partially paid, same number). `SubscriptionEntry` is
 * the ledger: charges and payments, which make up the outstanding balance.
 */
const invoiceSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    number: { type: Number, required: true },
    invoiceNumber: { type: String, required: true, unique: true }, // CF-INV-0001
    billingDuration: String,
    lines: { type: [{ label: String, amount: Number, _id: false }], default: [] },
    periodAmount: { type: Number, required: true },
    previousBalance: { type: Number, default: 0 },
    totalDue: { type: Number, required: true },
    payBy: String, // YYYY-MM-DD
    periodFrom: Date,
    periodTo: Date,
    status: { type: String, enum: ['due', 'paid', 'partially_paid', 'cancelled'], default: 'due' },
    paidAmount: { type: Number, default: 0 },
    method: String,
    paidAt: Date,
    note: String,
    byName: String,
  },
  { timestamps: true },
);
invoiceSchema.index({ businessId: 1, createdAt: -1 });

export interface SubscriptionInvoiceDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  number: number;
  invoiceNumber: string;
  billingDuration?: string;
  lines: { label: string; amount: number }[];
  periodAmount: number;
  previousBalance: number;
  totalDue: number;
  payBy?: string;
  periodFrom?: Date;
  periodTo?: Date;
  status: 'due' | 'paid' | 'partially_paid' | 'cancelled';
  paidAmount: number;
  method?: string;
  paidAt?: Date;
  note?: string;
  byName?: string;
  createdAt: Date;
}
export const SubscriptionInvoice: Model<SubscriptionInvoiceDoc> = defineModel<SubscriptionInvoiceDoc>('SubscriptionInvoice', invoiceSchema);

const entrySchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    kind: { type: String, enum: ['charge', 'payment'], required: true },
    amount: { type: Number, required: true, min: 0 },
    invoiceNumber: String,
    method: String,
    note: String,
    byName: String,
  },
  { timestamps: true },
);
entrySchema.index({ businessId: 1, createdAt: -1 });

export interface SubscriptionEntryDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  kind: 'charge' | 'payment';
  amount: number;
  invoiceNumber?: string;
  method?: string;
  note?: string;
  byName?: string;
  createdAt: Date;
}
export const SubscriptionEntry: Model<SubscriptionEntryDoc> = defineModel<SubscriptionEntryDoc>('SubscriptionEntry', entrySchema);
