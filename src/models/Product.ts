import mongoose, { Schema, type Model } from 'mongoose';
import { defineModel } from './_model';

export const MEDICINE_FORMS = ['Tablet', 'Capsule', 'Syrup', 'Suspension', 'Injection', 'Drip', 'Drops', 'Cream', 'Ointment', 'Sachet', 'Inhaler', 'Suppository', 'Device', 'Other'] as const;

/**
 * Medicine / pharmacy item (handover 6.5). Stock lives in batches, each tied to
 * a branch. Quantities are in BASE units (tablets, bottles…); a pack (strip,
 * box) is `unitsPerPack` base units. Sales take the earliest expiry first (rule 8).
 */
const batchSchema = new Schema(
  {
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    batchNumber: { type: String, required: true, trim: true },
    expiry: { type: String, required: true }, // YYYY-MM-DD
    quantity: { type: Number, required: true, min: 0 },
    purchasePrice: { type: Number, default: 0 }, // per base unit
    supplierId: { type: Schema.Types.ObjectId, ref: 'Supplier' },
    purchaseId: { type: Schema.Types.ObjectId, ref: 'Purchase' },
    receivedAt: { type: Date, default: Date.now },
  },
  { _id: true },
);

const productSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    name: { type: String, required: true, trim: true }, // Panadol 500mg
    urduName: String,
    genericName: String, // Paracetamol
    company: String,
    category: String,
    form: { type: String, enum: MEDICINE_FORMS, default: 'Tablet' },
    barcode: { type: String, trim: true },
    unit: { type: String, default: 'Tablet' }, // base unit name
    packName: { type: String, default: 'Strip' },
    unitsPerPack: { type: Number, default: 1, min: 1 },
    salePrice: { type: Number, required: true, min: 0 }, // per base unit
    packSalePrice: Number, // optional price for a whole pack
    purchasePrice: { type: Number, default: 0 }, // last cost per base unit
    lowStockThreshold: { type: Number, default: 10 },
    rackLocation: String,
    prescriptionRequired: { type: Boolean, default: false },
    batches: { type: [batchSchema], default: [] },
    isActive: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false }, // soft delete (handover 8, rule 12)
  },
  { timestamps: true },
);
productSchema.index({ businessId: 1, name: 1 });
productSchema.index({ businessId: 1, genericName: 1 });
productSchema.index({ businessId: 1, barcode: 1 }, { unique: true, partialFilterExpression: { barcode: { $type: 'string', $gt: '' } } });

export interface BatchDoc {
  _id: mongoose.Types.ObjectId;
  branchId: mongoose.Types.ObjectId;
  batchNumber: string;
  expiry: string;
  quantity: number;
  purchasePrice: number;
  supplierId?: mongoose.Types.ObjectId;
  purchaseId?: mongoose.Types.ObjectId;
  receivedAt: Date;
}
export interface ProductDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  name: string;
  urduName?: string;
  genericName?: string;
  company?: string;
  category?: string;
  form: (typeof MEDICINE_FORMS)[number];
  barcode?: string;
  unit: string;
  packName: string;
  unitsPerPack: number;
  salePrice: number;
  packSalePrice?: number;
  purchasePrice: number;
  lowStockThreshold: number;
  rackLocation?: string;
  prescriptionRequired: boolean;
  batches: BatchDoc[];
  isActive: boolean;
  isDeleted: boolean;
  createdAt: Date;
  updatedAt: Date;
}
export const Product: Model<ProductDoc> = defineModel<ProductDoc>('Product', productSchema);
