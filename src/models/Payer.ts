import mongoose, { Schema, type Model } from 'mongoose';
import { defineModel } from './_model';

/**
 * Phase 5: who pays besides the patient. Payer master (govt card schemes,
 * corporate panels, insurance) with a rate card and co-pay; fixed-price
 * packages; claims raised to the payer and their lifecycle.
 */
export const PAYER_KINDS = ['govt_card', 'panel', 'insurance'] as const;
export type PayerKind = (typeof PAYER_KINDS)[number];

const payerSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, required: true },
    name: { type: String, required: true, trim: true }, // "Sehat Card", "PTCL panel", "Jubilee Health"
    kind: { type: String, enum: PAYER_KINDS, required: true },
    code: String,
    contactName: String,
    phone: String,
    email: String,
    address: String,
    /** Patient pays this % of each bill; the payer the rest. */
    coPayPercent: { type: Number, default: 0, min: 0, max: 100 },
    /** Days the payer takes to pay (aging report flags claims past this). */
    creditDays: { type: Number, default: 30 },
    /** Agreed prices; items not listed use the normal price less \`discountPercent\`. */
    rateCard: { type: [{ serviceId: Schema.Types.ObjectId, name: String, price: Number, _id: false }], default: [] },
    discountPercent: { type: Number, default: 0, min: 0, max: 100 },
    /** Consultation fee for panel patients (empty = the doctor's fee). */
    consultationFee: Number,
    opd: { type: Boolean, default: true },
    ipd: { type: Boolean, default: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);
payerSchema.index({ businessId: 1, name: 1 }, { unique: true });

export interface PayerDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  name: string;
  kind: PayerKind;
  code?: string;
  contactName?: string;
  phone?: string;
  email?: string;
  address?: string;
  coPayPercent: number;
  creditDays: number;
  rateCard: { serviceId: mongoose.Types.ObjectId; name?: string; price: number }[];
  discountPercent: number;
  consultationFee?: number;
  opd: boolean;
  ipd: boolean;
  isActive: boolean;
}
export const Payer: Model<PayerDoc> = defineModel<PayerDoc>('Payer', payerSchema);

/** Fixed-price package (e.g. "C-section, 2 ward days"): price covers what it lists; the rest is billed as extra. */
const packageSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, required: true },
    name: { type: String, required: true, trim: true },
    price: { type: Number, required: true, min: 0 },
    /** Ward days included (each extra day is billed at the bed rate). */
    roomDays: { type: Number, default: 0 },
    covers: {
      visits: { type: Boolean, default: true },
      procedures: { type: Boolean, default: true },
      medicines: { type: Boolean, default: false },
      serviceIds: { type: [Schema.Types.ObjectId], default: [] },
    },
    notes: String,
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);
packageSchema.index({ businessId: 1, name: 1 }, { unique: true });

export interface PackageDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  name: string;
  price: number;
  roomDays: number;
  covers: { visits: boolean; procedures: boolean; medicines: boolean; serviceIds: mongoose.Types.ObjectId[] };
  notes?: string;
  isActive: boolean;
}
export const CarePackage: Model<PackageDoc> = defineModel<PackageDoc>('CarePackage', packageSchema);

export const CLAIM_STATUSES = ['pending', 'submitted', 'approved', 'partly_approved', 'rejected', 'paid'] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

const claimSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, required: true },
    branchId: { type: Schema.Types.ObjectId, required: true },
    payerId: { type: Schema.Types.ObjectId, ref: 'Payer', required: true },
    payerName: String,
    number: { type: Number, required: true }, // CLM-0001
    sourceType: { type: String, enum: ['token', 'admission'], required: true },
    sourceId: { type: Schema.Types.ObjectId, required: true },
    sourceLabel: String,
    patientId: { type: Schema.Types.ObjectId, ref: 'Patient' },
    patientName: String,
    mrNumber: Number,
    memberNo: String, // card / employee / policy number
    serviceDate: { type: Date, required: true },
    amount: { type: Number, required: true }, // claimed
    status: { type: String, enum: CLAIM_STATUSES, default: 'pending' },
    submittedAt: Date,
    payerRef: String, // payer's claim / batch number
    approvedAmount: Number,
    deduction: Number,
    deductionReason: String,
    paidAmount: { type: Number, default: 0 },
    paidAt: Date,
    paymentRef: String,
    history: { type: [{ at: Date, status: String, note: String, byName: String, _id: false }], default: [] },
  },
  { timestamps: true },
);
claimSchema.index({ businessId: 1, sourceType: 1, sourceId: 1 }, { unique: true });
claimSchema.index({ businessId: 1, status: 1, payerId: 1 });
claimSchema.index({ businessId: 1, number: 1 }, { unique: true });

export interface ClaimDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  branchId: mongoose.Types.ObjectId;
  payerId: mongoose.Types.ObjectId;
  payerName?: string;
  number: number;
  sourceType: 'token' | 'admission';
  sourceId: mongoose.Types.ObjectId;
  sourceLabel?: string;
  patientId?: mongoose.Types.ObjectId;
  patientName?: string;
  mrNumber?: number;
  memberNo?: string;
  serviceDate: Date;
  amount: number;
  status: ClaimStatus;
  submittedAt?: Date;
  payerRef?: string;
  approvedAmount?: number;
  deduction?: number;
  deductionReason?: string;
  paidAmount: number;
  paidAt?: Date;
  paymentRef?: string;
  history: { at: Date; status: string; note?: string; byName?: string }[];
  createdAt: Date;
}
export const Claim: Model<ClaimDoc> = defineModel<ClaimDoc>('Claim', claimSchema);
