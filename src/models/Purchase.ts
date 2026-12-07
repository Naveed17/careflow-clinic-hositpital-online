import mongoose, { Schema, type Model } from 'mongoose';
import { defineModel } from './_model';

/** Stock received from a supplier. Each line becomes one batch on the product. */
const lineSchema = new Schema(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    name: { type: String, required: true },
    batchId: { type: Schema.Types.ObjectId },
    batchNumber: { type: String, required: true },
    expiry: { type: String, required: true },
    packs: { type: Number, default: 0, min: 0 },
    loose: { type: Number, default: 0, min: 0 }, // extra base units
    bonus: { type: Number, default: 0, min: 0 }, // free base units
    quantity: { type: Number, required: true, min: 1 }, // base units received incl. bonus
    packCost: { type: Number, required: true, min: 0 },
    unitCost: { type: Number, required: true, min: 0 }, // per base unit, bonus spread in
    lineTotal: { type: Number, required: true, min: 0 },
  },
  { _id: true },
);

const purchaseSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    purchaseNumber: { type: Number, required: true },
    supplierId: { type: Schema.Types.ObjectId, ref: 'Supplier', required: true },
    supplierName: String,
    supplierInvoice: String,
    date: { type: String, required: true },
    lines: { type: [lineSchema], default: [] },
    subtotal: { type: Number, required: true },
    discount: { type: Number, default: 0 },
    tax: { type: Number, default: 0 },
    freight: { type: Number, default: 0 },
    total: { type: Number, required: true },
    paid: { type: Number, default: 0 },
    paidMethod: String,
    owed: { type: Number, default: 0 },
    notes: String,
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    createdByName: String,
  },
  { timestamps: true },
);
purchaseSchema.index({ businessId: 1, branchId: 1, date: -1 });
purchaseSchema.index({ businessId: 1, purchaseNumber: 1 }, { unique: true });

export interface PurchaseLine {
  _id: mongoose.Types.ObjectId;
  productId: mongoose.Types.ObjectId;
  name: string;
  batchId?: mongoose.Types.ObjectId;
  batchNumber: string;
  expiry: string;
  packs: number;
  loose: number;
  bonus: number;
  quantity: number;
  packCost: number;
  unitCost: number;
  lineTotal: number;
}
export interface PurchaseDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  branchId: mongoose.Types.ObjectId;
  purchaseNumber: number;
  supplierId: mongoose.Types.ObjectId;
  supplierName?: string;
  supplierInvoice?: string;
  date: string;
  lines: PurchaseLine[];
  subtotal: number;
  discount: number;
  tax?: number;
  freight?: number;
  total: number;
  paid: number;
  paidMethod?: string;
  owed: number;
  notes?: string;
  createdBy: mongoose.Types.ObjectId;
  createdByName?: string;
  createdAt: Date;
}
export const Purchase: Model<PurchaseDoc> = defineModel<PurchaseDoc>('Purchase', purchaseSchema);
