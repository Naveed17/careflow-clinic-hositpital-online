import mongoose, { Schema, type Model } from 'mongoose';
import { defineModel } from './_model';
import { PAYMENT_METHODS } from '@/lib/money';

export const EXPENSE_CATEGORIES = [
  'Salaries',
  'Rent',
  'Electricity',
  'Gas',
  'Water',
  'Internet & phone',
  'Medical supplies',
  'Lab supplies',
  'Repairs & maintenance',
  'Cleaning',
  'Fuel & transport',
  'Food & tea',
  'Printing & stationery',
  'Marketing',
  'Taxes & fees',
  'Other',
] as const;

/** Money spent (handover 6.14). Cash ones go into the ledger and the open shift. */
const expenseSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    date: { type: String, required: true }, // YYYY-MM-DD (Pakistan)
    category: { type: String, required: true },
    amount: { type: Number, required: true, min: 1 },
    method: { type: String, enum: PAYMENT_METHODS.filter((m) => m !== 'credit'), required: true },
    paidTo: String,
    description: String,
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    createdByName: String,
    isDeleted: { type: Boolean, default: false },
    deletedReason: String,
  },
  { timestamps: true },
);
expenseSchema.index({ businessId: 1, branchId: 1, date: -1 });

export interface ExpenseDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  branchId: mongoose.Types.ObjectId;
  date: string;
  category: string;
  amount: number;
  method: string;
  paidTo?: string;
  description?: string;
  createdBy: mongoose.Types.ObjectId;
  createdByName?: string;
  isDeleted: boolean;
  deletedReason?: string;
  createdAt: Date;
}
export const Expense: Model<ExpenseDoc> = defineModel<ExpenseDoc>('Expense', expenseSchema);
