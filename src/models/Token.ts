import mongoose, { Schema, type Model } from 'mongoose';
import { defineModel } from './_model';
import { PAYMENT_METHODS, type PaymentMethod } from '@/lib/money';
import {
  CHARGE_KINDS,
  FEE_TYPES,
  LINE_STATUSES,
  PAYER_TYPES,
  TOKEN_STATUSES,
  TOKEN_TYPES,
  type ChargeKind,
  type FeeType,
  type LineStatus,
  type PayerType,
  type TokenStatus,
  type TokenType,
} from '@/lib/opd';

/**
 * F3 charge line: every billable thing on a token has this shape, so IPD/ER
 * can reuse it and reports/commission read one format.
 */
const refundSchema = new Schema(
  {
    amount: { type: Number, required: true, min: 1 },
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    reason: { type: String, required: true },
    at: { type: Date, default: Date.now },
    by: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    byName: String,
  },
  { _id: true },
);

const chargeLineSchema = new Schema(
  {
    kind: { type: String, enum: CHARGE_KINDS, required: true },
    serviceId: { type: Schema.Types.ObjectId, ref: 'Service' },
    label: { type: String, required: true },
    /** Doctor who earns on this line (consultant / radiologist). */
    doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor' },
    packageId: { type: Schema.Types.ObjectId }, // Phase 5
    feeType: { type: String, enum: FEE_TYPES }, // consultation only
    procedureId: { type: Schema.Types.ObjectId }, // phase 8
    price: { type: Number, required: true, min: 0 },
    discount: { type: Number, default: 0, min: 0 },
    /** Who pays this line: the patient, or the govt card scheme. */
    payerShare: { type: String, enum: ['patient', 'scheme'], default: 'patient' },
    coPay: Number, // phase 5: patient's part of a panel line
    status: { type: String, enum: LINE_STATUSES }, // tests: pending → processing → ready
    reportUrl: String,
    refunds: { type: [refundSchema], default: [] },
    addedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    addedAt: { type: Date, default: Date.now },
  },
  { _id: true },
);

const paymentSchema = new Schema(
  {
    /** Negative only for method "credit": an amount taken back off the khata. */
    amount: { type: Number, required: true },
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    at: { type: Date, default: Date.now },
    by: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    byName: String,
  },
  { _id: true },
);

const tokenSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    /** Pakistan date YYYY-MM-DD. Token numbers reset per this date. */
    date: { type: String, required: true },
    tokenNumber: { type: Number, required: true },
    /** Running number with a settable start (handover 6.2). */
    treatmentNumber: { type: Number, required: true },
    type: { type: String, enum: TOKEN_TYPES, default: 'regular' },
    status: { type: String, enum: TOKEN_STATUSES, default: 'waiting' },

    patientId: { type: Schema.Types.ObjectId, ref: 'Patient', required: true },
    /** Snapshot for lists and prints, so old tokens keep the name as it was. */
    patientSnapshot: {
      name: String,
      mrNumber: Number,
      guardian: String,
      age: String,
      gender: String,
      phone: String,
    },
    doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor' }, // empty for Test Only
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department' },

    payer: {
      type: { type: String, enum: PAYER_TYPES, default: 'cash' },
      scheme: String, // e.g. Sehat Card
      region: String,
      cnic: String,
      /** Phase 5: panel / insurance from the payer master. */
      payerId: { type: Schema.Types.ObjectId, ref: 'Payer' },
      coPayPercent: Number,
      memberNo: String,
    },
    /** Test Only token: the doctor who asked for the tests (no fee, not in their queue). */
    orderedByDoctorId: { type: Schema.Types.ObjectId, ref: 'Doctor' },
    referredBy: String,
    reason: String,
    notes: String,
    vitals: {
      bp: String,
      pulse: Number,
      temp: Number,
      weight: Number,
      height: Number,
      spo2: Number,
      sugar: Number,
    },

    charges: { type: [chargeLineSchema], default: [] },
    payments: { type: [paymentSchema], default: [] },

    times: {
      calledAt: Date,
      startedAt: Date,
      completedAt: Date,
    },
    cancel: {
      at: Date,
      by: { type: Schema.Types.ObjectId, ref: 'User' },
      reason: String,
    },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);
tokenSchema.index({ businessId: 1, branchId: 1, date: 1, status: 1 });
tokenSchema.index({ businessId: 1, patientId: 1, date: -1 });
tokenSchema.index({ businessId: 1, branchId: 1, date: 1, doctorId: 1 });

export interface RefundDoc {
  _id: mongoose.Types.ObjectId;
  amount: number;
  method: PaymentMethod;
  reason: string;
  at: Date;
  by: mongoose.Types.ObjectId;
  byName?: string;
}
export interface ChargeLineDoc {
  _id: mongoose.Types.ObjectId;
  kind: ChargeKind;
  serviceId?: mongoose.Types.ObjectId;
  label: string;
  doctorId?: mongoose.Types.ObjectId;
  packageId?: mongoose.Types.ObjectId;
  feeType?: FeeType;
  price: number;
  discount: number;
  payerShare: 'patient' | 'scheme';
  coPay?: number;
  status?: LineStatus;
  reportUrl?: string;
  refunds: RefundDoc[];
  addedBy?: mongoose.Types.ObjectId;
  addedAt: Date;
}
export interface PaymentDoc {
  _id: mongoose.Types.ObjectId;
  amount: number;
  method: PaymentMethod;
  at: Date;
  by: mongoose.Types.ObjectId;
  byName?: string;
}
export interface TokenDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  branchId: mongoose.Types.ObjectId;
  date: string;
  tokenNumber: number;
  treatmentNumber: number;
  type: TokenType;
  status: TokenStatus;
  patientId: mongoose.Types.ObjectId;
  patientSnapshot: { name: string; mrNumber: number; guardian?: string; age?: string; gender?: string; phone?: string };
  doctorId?: mongoose.Types.ObjectId;
  departmentId?: mongoose.Types.ObjectId;
  payer: { type: PayerType; scheme?: string; region?: string; cnic?: string; payerId?: mongoose.Types.ObjectId; coPayPercent?: number; memberNo?: string };
  orderedByDoctorId?: mongoose.Types.ObjectId;
  referredBy?: string;
  reason?: string;
  notes?: string;
  vitals?: { bp?: string; pulse?: number; temp?: number; weight?: number; height?: number; spo2?: number; sugar?: number };
  charges: ChargeLineDoc[];
  payments: PaymentDoc[];
  times: { calledAt?: Date; startedAt?: Date; completedAt?: Date };
  cancel?: { at?: Date; by?: mongoose.Types.ObjectId; reason?: string };
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}
export const Token: Model<TokenDoc> = defineModel<TokenDoc>('Token', tokenSchema);
