import mongoose, { Schema, type Model } from 'mongoose';
import { defineModel } from './_model';
import { PAYMENT_METHODS } from '@/lib/money';
import { DISCHARGE_CONDITIONS, DISCHARGE_TYPES, TRIAGE, type DischargeType, type Triage } from '@/lib/ipd';

export const IPD_CHARGE_KINDS = ['doctor_visit', 'service', 'pharmacy', 'procedure', 'er_fee', 'other'] as const;
export type IpdChargeKind = (typeof IPD_CHARGE_KINDS)[number];

/**
 * IPD admission or ER visit (kind "er"); ER → IPD keeps the same record and
 * bill (handover 6.8). Room charge is computed live from `stays`, everything
 * else is an F3 charge line.
 */
const staySchema = new Schema(
  {
    bedId: { type: Schema.Types.ObjectId, ref: 'Bed', required: true },
    wardId: { type: Schema.Types.ObjectId, ref: 'Ward', required: true },
    wardName: String,
    bedName: String,
    rateType: { type: String, enum: ['daily', 'hourly'], required: true },
    rate: { type: Number, required: true },
    from: { type: Date, required: true },
    to: Date,
  },
  { _id: true },
);

const refundSchema = new Schema(
  { amount: { type: Number, required: true, min: 1 }, reason: { type: String, required: true }, at: { type: Date, default: Date.now }, by: Schema.Types.ObjectId, byName: String },
  { _id: true },
);

const chargeSchema = new Schema(
  {
    kind: { type: String, enum: IPD_CHARGE_KINDS, required: true },
    label: { type: String, required: true },
    serviceId: { type: Schema.Types.ObjectId, ref: 'Service' },
    doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor' }, // earning doctor
    procedureId: { type: Schema.Types.ObjectId, ref: 'Procedure' },
    packageId: { type: Schema.Types.ObjectId }, // Phase 5
    date: { type: String }, // YYYY-MM-DD (doctor visits)
    price: { type: Number, required: true, min: 0 },
    discount: { type: Number, default: 0, min: 0 },
    payerShare: { type: String, enum: ['patient', 'scheme'], default: 'patient' },
    status: { type: String, enum: ['pending', 'processing', 'ready'] }, // tests
    refunds: { type: [refundSchema], default: [] },
    addedBy: Schema.Types.ObjectId,
    addedByName: String,
    addedAt: { type: Date, default: Date.now },
  },
  { _id: true },
);

const paymentSchema = new Schema(
  {
    kind: { type: String, enum: ['advance', 'deposit', 'final', 'returned'], required: true },
    amount: { type: Number, required: true, min: 1 },
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    receiptNumber: Number,
    at: { type: Date, default: Date.now },
    by: Schema.Types.ObjectId,
    byName: String,
    note: String,
  },
  { _id: true },
);

const vitalsSchema = new Schema(
  { at: { type: Date, default: Date.now }, bp: String, pulse: Number, temp: Number, spo2: Number, resp: Number, sugar: Number, note: String, by: Schema.Types.ObjectId, byName: String },
  { _id: true },
);

const admissionSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    kind: { type: String, enum: ['ipd', 'er'], required: true },
    admissionNumber: Number, // ADM-0001 (IPD, or set on Convert to IPD)
    erNumber: Number, // ER-0001
    status: { type: String, enum: ['admitted', 'discharged'], default: 'admitted' },
    patientId: { type: Schema.Types.ObjectId, ref: 'Patient', required: true },
    patientSnapshot: { name: String, mrNumber: Number, guardian: String, age: String, gender: String, phone: String },
    doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor' },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department' },
    triage: { type: String, enum: TRIAGE },
    complaint: String,
    diagnosis: String,
    admittedAt: { type: Date, default: Date.now },
    convertedToIpdAt: Date,
    stays: { type: [staySchema], default: [] },
    payer: {
      type: { type: String, enum: ['cash', 'govt_card', 'panel'], default: 'cash' },
      scheme: String,
      cnic: String,
      region: String,
      /** Phase 5: panel / insurance from the payer master. */
      payerId: { type: Schema.Types.ObjectId, ref: 'Payer' },
      coPayPercent: Number,
      memberNo: String,
    },
    /** Phase 5: fixed-price package; covered lines carry its packageId. */
    package: {
      packageId: Schema.Types.ObjectId,
      name: String,
      price: Number,
      roomDays: Number,
      covers: { visits: Boolean, procedures: Boolean, medicines: Boolean, serviceIds: [Schema.Types.ObjectId] },
    },
    charges: { type: [chargeSchema], default: [] },
    payments: { type: [paymentSchema], default: [] },
    discount: { amount: { type: Number, default: 0 }, reason: String },
    vitals: { type: [vitalsSchema], default: [] },
    attendant: { name: String, relation: String, phone: String },
    discharge: {
      at: Date,
      type: { type: String, enum: DISCHARGE_TYPES },
      condition: { type: String, enum: DISCHARGE_CONDITIONS },
      referredTo: String,
      summary: { diagnosis: String, procedures: String, treatment: String, advice: String, followUp: String },
      override: { by: Schema.Types.ObjectId, byName: String, reason: String, blockers: [String] },
      creditAmount: Number, // unpaid balance moved to the patient's khata
      gatePassNumber: Number,
      by: Schema.Types.ObjectId,
      byName: String,
      /** Bill frozen at discharge. */
      bill: Schema.Types.Mixed,
    },
    /** Phase 7: medicines to take home (Discharge Certificate). */
    dischargeMedicines: {
      type: [{ drug: String, dose: String, frequency: String, duration: String, instructions: String, urdu: String, _id: false }],
      default: [],
    },
    /** Phase 7: nurse checked unused ward medicines were returned to the pharmacy. */
    wardMedsCheck: { at: Date, byName: String, note: String },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);
admissionSchema.index({ businessId: 1, branchId: 1, status: 1, kind: 1 });
admissionSchema.index({ businessId: 1, admissionNumber: 1 });
admissionSchema.index({ businessId: 1, erNumber: 1 });
admissionSchema.index({ businessId: 1, patientId: 1, admittedAt: -1 });

export interface StayDoc {
  _id: mongoose.Types.ObjectId;
  bedId: mongoose.Types.ObjectId;
  wardId: mongoose.Types.ObjectId;
  wardName?: string;
  bedName?: string;
  rateType: 'daily' | 'hourly';
  rate: number;
  from: Date;
  to?: Date;
}
export interface IpdChargeDoc {
  _id: mongoose.Types.ObjectId;
  kind: IpdChargeKind;
  label: string;
  serviceId?: mongoose.Types.ObjectId;
  doctorId?: mongoose.Types.ObjectId;
  procedureId?: mongoose.Types.ObjectId;
  date?: string;
  price: number;
  discount: number;
  payerShare: 'patient' | 'scheme';
  status?: 'pending' | 'processing' | 'ready';
  refunds: { _id: mongoose.Types.ObjectId; amount: number; reason: string; at: Date; byName?: string }[];
  addedByName?: string;
  addedAt: Date;
}
export interface IpdPaymentDoc {
  _id: mongoose.Types.ObjectId;
  kind: 'advance' | 'deposit' | 'final' | 'returned';
  amount: number;
  method: string;
  receiptNumber?: number;
  at: Date;
  byName?: string;
  note?: string;
}
export interface AdmissionDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  branchId: mongoose.Types.ObjectId;
  kind: 'ipd' | 'er';
  admissionNumber?: number;
  erNumber?: number;
  status: 'admitted' | 'discharged';
  patientId: mongoose.Types.ObjectId;
  patientSnapshot: { name: string; mrNumber: number; guardian?: string; age?: string; gender?: string; phone?: string };
  doctorId?: mongoose.Types.ObjectId;
  departmentId?: mongoose.Types.ObjectId;
  triage?: Triage;
  complaint?: string;
  diagnosis?: string;
  admittedAt: Date;
  convertedToIpdAt?: Date;
  stays: StayDoc[];
  payer: { type: 'cash' | 'govt_card' | 'panel'; scheme?: string; cnic?: string; region?: string; payerId?: mongoose.Types.ObjectId; coPayPercent?: number; memberNo?: string };
  package?: { packageId?: mongoose.Types.ObjectId; name?: string; price?: number; roomDays?: number; covers?: { visits?: boolean; procedures?: boolean; medicines?: boolean; serviceIds?: mongoose.Types.ObjectId[] } };
  charges: IpdChargeDoc[];
  payments: IpdPaymentDoc[];
  discount: { amount: number; reason?: string };
  vitals: { _id: mongoose.Types.ObjectId; at: Date; bp?: string; pulse?: number; temp?: number; spo2?: number; resp?: number; sugar?: number; note?: string; byName?: string }[];
  attendant?: { name?: string; relation?: string; phone?: string };
  discharge?: {
    at?: Date;
    type?: DischargeType;
    condition?: string;
    referredTo?: string;
    summary?: { diagnosis?: string; procedures?: string; treatment?: string; advice?: string; followUp?: string };
    override?: { by?: mongoose.Types.ObjectId; byName?: string; reason?: string; blockers?: string[] };
    creditAmount?: number;
    gatePassNumber?: number;
    byName?: string;
    bill?: unknown;
  };
  dischargeMedicines: DischargeMedicine[];
  wardMedsCheck?: { at?: Date; byName?: string; note?: string };
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
}
export interface DischargeMedicine {
  drug: string;
  dose?: string;
  frequency?: string;
  duration?: string;
  instructions?: string;
  urdu?: string;
}
export const Admission: Model<AdmissionDoc> = defineModel<AdmissionDoc>('Admission', admissionSchema);
