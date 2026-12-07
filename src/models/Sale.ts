import mongoose, { Schema, type Model } from 'mongoose';
import { defineModel } from './_model';

/**
 * Pharmacy sale or return (handover 6.5). A return is its own document (type
 * "return") pointing at the original sale; nothing is edited in place.
 * Ward pharmacy: `admissionId` set, charged to the IPD bill (handover 6.7).
 */
const takenSchema = new Schema(
  {
    batchId: { type: Schema.Types.ObjectId, required: true },
    batchNumber: String,
    expiry: String,
    quantity: { type: Number, required: true },
    unitCost: { type: Number, default: 0 },
  },
  { _id: false },
);

const itemSchema = new Schema(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    name: { type: String, required: true },
    sellUnit: { type: String, enum: ['unit', 'pack'], default: 'unit' },
    unitLabel: String,
    displayQty: { type: Number, required: true },
    quantity: { type: Number, required: true, min: 1 }, // base units
    unitPrice: { type: Number, required: true, min: 0 }, // per displayQty unit
    discountPct: { type: Number, default: 0, min: 0, max: 100 },
    lineTotal: { type: Number, required: true, min: 0 },
    cost: { type: Number, default: 0 },
    batches: { type: [takenSchema], default: [] },
    originalItemId: { type: Schema.Types.ObjectId },
    returnedQty: { type: Number, default: 0 }, // base units returned so far (on a sale)
  },
  { _id: true },
);

const saleSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    type: { type: String, enum: ['sale', 'return'], default: 'sale' },
    invoiceNumber: { type: String, required: true }, // I-0001 / RTN-2026-0001
    originalSaleId: { type: Schema.Types.ObjectId, ref: 'Sale' },
    items: { type: [itemSchema], default: [] },
    subtotal: { type: Number, required: true },
    lineDiscount: { type: Number, default: 0 },
    billDiscount: { type: Number, default: 0 },
    grandTotal: { type: Number, required: true },
    payments: { type: [{ method: String, amount: Number, _id: false }], default: [] },
    customerId: { type: Schema.Types.ObjectId, ref: 'Patient' },
    customerName: String,
    customerPhone: String,
    admissionId: { type: Schema.Types.ObjectId, ref: 'Admission' },
    admissionLabel: String,
    admissionLineId: { type: Schema.Types.ObjectId },
    cashierId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    cashierName: String,
    returnedAmount: { type: Number, default: 0 },
    reason: String,
    clientSaleId: String, // offline POS: never save the same queued sale twice
  },
  { timestamps: true },
);
saleSchema.index({ businessId: 1, branchId: 1, createdAt: -1 });
saleSchema.index({ businessId: 1, invoiceNumber: 1 }, { unique: true });
saleSchema.index({ businessId: 1, clientSaleId: 1 }, { unique: true, partialFilterExpression: { clientSaleId: { $type: 'string' } } });

/** Every stock change, for reports and the activity trail. */
const stockMoveSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    productName: String,
    batchId: Schema.Types.ObjectId,
    batchNumber: String,
    kind: { type: String, enum: ['purchase', 'sale', 'return', 'adjust', 'damage', 'expired', 'loss', 'internal', 'supplier_return'], required: true },
    quantity: { type: Number, required: true }, // + in, − out (base units)
    value: { type: Number, default: 0 }, // at purchase cost
    ref: { model: String, id: Schema.Types.ObjectId, label: String },
    reason: String,
    userId: Schema.Types.ObjectId,
    userName: String,
    at: { type: Date, default: Date.now },
  },
  { timestamps: false },
);
stockMoveSchema.index({ businessId: 1, branchId: 1, at: -1 });
stockMoveSchema.index({ businessId: 1, productId: 1, at: -1 });

export interface SaleItem {
  _id: mongoose.Types.ObjectId;
  productId: mongoose.Types.ObjectId;
  name: string;
  sellUnit: 'unit' | 'pack';
  unitLabel?: string;
  displayQty: number;
  quantity: number;
  unitPrice: number;
  discountPct: number;
  lineTotal: number;
  cost: number;
  batches: { batchId: mongoose.Types.ObjectId; batchNumber?: string; expiry?: string; quantity: number; unitCost: number }[];
  originalItemId?: mongoose.Types.ObjectId;
  returnedQty: number;
}
export interface SaleDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  branchId: mongoose.Types.ObjectId;
  type: 'sale' | 'return';
  invoiceNumber: string;
  originalSaleId?: mongoose.Types.ObjectId;
  items: SaleItem[];
  subtotal: number;
  lineDiscount: number;
  billDiscount: number;
  grandTotal: number;
  payments: { method: string; amount: number }[];
  customerId?: mongoose.Types.ObjectId;
  customerName?: string;
  customerPhone?: string;
  admissionId?: mongoose.Types.ObjectId;
  admissionLabel?: string;
  admissionLineId?: mongoose.Types.ObjectId;
  cashierId: mongoose.Types.ObjectId;
  cashierName?: string;
  returnedAmount: number;
  reason?: string;
  clientSaleId?: string;
  createdAt: Date;
}
export interface StockMoveDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  branchId: mongoose.Types.ObjectId;
  productId: mongoose.Types.ObjectId;
  batchId?: mongoose.Types.ObjectId;
  ref?: { model?: string; id?: mongoose.Types.ObjectId; label?: string };
  userId?: mongoose.Types.ObjectId;
  productName?: string;
  batchNumber?: string;
  kind: 'purchase' | 'sale' | 'return' | 'adjust' | 'damage' | 'expired' | 'loss' | 'internal' | 'supplier_return';
  quantity: number;
  value: number;
  reason?: string;
  userName?: string;
  at: Date;
}
export const Sale: Model<SaleDoc> = defineModel<SaleDoc>('Sale', saleSchema);
export const StockMove: Model<StockMoveDoc> = defineModel<StockMoveDoc>('StockMove', stockMoveSchema);
