import mongoose, { Schema, type Model } from 'mongoose';
import { defineModel } from './_model';

/** A dialysis unit (Unit 1, Unit 2…). The hospital manages the list per branch. */
const unitSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, required: true },
    branchId: { type: Schema.Types.ObjectId, required: true },
    name: { type: String, required: true, trim: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);
unitSchema.index({ businessId: 1, branchId: 1, name: 1 });

export interface DialysisUnitDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  branchId: mongoose.Types.ObjectId;
  name: string;
  isActive: boolean;
}
export const DialysisUnit: Model<DialysisUnitDoc> = defineModel<DialysisUnitDoc>('DialysisUnit', unitSchema);

/**
 * Dialysis register: one row per entry, the same columns as the paper register,
 * plus the unit, session count and the govt claim steps (docs scanned →
 * submitted → cheque released). A released cheque covering many patients is a
 * DialysisClearance; each covered row keeps its share of it.
 */
const entrySchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, required: true },
    branchId: { type: Schema.Types.ObjectId, required: true },
    srNo: { type: Number, required: true },
    unitId: { type: Schema.Types.ObjectId, ref: 'DialysisUnit' },
    unitName: String,
    visitingId: String,
    patientId: { type: Schema.Types.ObjectId, ref: 'Patient' },
    mrNumber: String,
    admittedAt: { type: Date, required: true },
    patientName: { type: String, required: true, trim: true },
    guardianRelation: { type: String, enum: ['S/O', 'D/O', 'W/O', 'B/O'] },
    guardianName: String,
    age: String,
    address: String,
    cnic: String,
    phone: String,
    vitals: String,
    nextOfKinName: String,
    nextOfKinRelation: String,
    procedure: String,
    payerType: { type: String, enum: ['ssp', 'private'], default: 'ssp' },
    dischargedAt: Date,
    finalDiagnosis: String,
    signedBy: String,
    sessions: { type: Number, default: 1, min: 1 },
    docsScanned: { type: Boolean, default: false },
    docsSubmitted: { type: Boolean, default: false },
    chequeReleased: { type: Boolean, default: false },
    chequeReleasedAt: Date,
    clearanceId: { type: Schema.Types.ObjectId, ref: 'DialysisClearance' },
    /** This patient's share of the cheque. */
    govtGross: Number,
    govtTax: Number,
    govtNet: Number,
    createdByName: String,
    isDeleted: { type: Boolean, default: false },
  },
  { timestamps: true },
);
entrySchema.index({ businessId: 1, branchId: 1, admittedAt: -1 });
entrySchema.index({ businessId: 1, branchId: 1, srNo: 1 });
entrySchema.index({ clearanceId: 1 });

export interface DialysisEntryDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  branchId: mongoose.Types.ObjectId;
  srNo: number;
  unitId?: mongoose.Types.ObjectId;
  unitName?: string;
  visitingId?: string;
  patientId?: mongoose.Types.ObjectId;
  mrNumber?: string;
  admittedAt: Date;
  patientName: string;
  guardianRelation?: 'S/O' | 'D/O' | 'W/O' | 'B/O';
  guardianName?: string;
  age?: string;
  address?: string;
  cnic?: string;
  phone?: string;
  vitals?: string;
  nextOfKinName?: string;
  nextOfKinRelation?: string;
  procedure?: string;
  payerType: 'ssp' | 'private';
  dischargedAt?: Date;
  finalDiagnosis?: string;
  signedBy?: string;
  sessions: number;
  docsScanned: boolean;
  docsSubmitted: boolean;
  chequeReleased: boolean;
  chequeReleasedAt?: Date;
  clearanceId?: mongoose.Types.ObjectId;
  govtGross?: number;
  govtTax?: number;
  govtNet?: number;
  createdByName?: string;
  isDeleted: boolean;
  createdAt: Date;
  updatedAt: Date;
}
export const DialysisEntry: Model<DialysisEntryDoc> = defineModel<DialysisEntryDoc>('DialysisEntry', entrySchema);

/** One govt cheque for many patients: gross, tax, net, and each patient's share by sessions. */
const clearanceSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, required: true },
    branchId: { type: Schema.Types.ObjectId, required: true },
    grossAmount: { type: Number, required: true, min: 0 },
    taxType: { type: String, enum: ['percent', 'fixed'], default: 'percent' },
    taxValue: { type: Number, default: 0 },
    taxAmount: { type: Number, default: 0 },
    netAmount: { type: Number, required: true, min: 0 },
    totalSessions: Number,
    perSessionNet: Number,
    chequeNo: String,
    chequeDate: String, // YYYY-MM-DD
    bank: String,
    note: String,
    entryIds: [{ type: Schema.Types.ObjectId, ref: 'DialysisEntry' }],
    /** Snapshot so the record still reads right if an entry is later edited. */
    entries: [
      { _id: false, srNo: Number, patientName: String, mrNumber: String, unitName: String, admittedAt: Date, sessions: Number, gross: Number, tax: Number, net: Number },
    ],
    createdByName: String,
  },
  { timestamps: true },
);
clearanceSchema.index({ businessId: 1, branchId: 1, createdAt: -1 });

export interface DialysisClearanceDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  branchId: mongoose.Types.ObjectId;
  grossAmount: number;
  taxType: 'percent' | 'fixed';
  taxValue: number;
  taxAmount: number;
  netAmount: number;
  totalSessions?: number;
  perSessionNet?: number;
  chequeNo?: string;
  chequeDate?: string;
  bank?: string;
  note?: string;
  entryIds: mongoose.Types.ObjectId[];
  entries: { srNo: number; patientName: string; mrNumber?: string; unitName?: string; admittedAt: Date; sessions: number; gross: number; tax: number; net: number }[];
  createdByName?: string;
  createdAt: Date;
  updatedAt: Date;
}
export const DialysisClearance: Model<DialysisClearanceDoc> = defineModel<DialysisClearanceDoc>('DialysisClearance', clearanceSchema);
