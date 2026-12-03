import mongoose, { Schema, type Model } from 'mongoose';
import { defineModel } from './_model';
import { ORDER_STATUSES, type LabFlag, type OrderStatus } from '@/lib/lab';

/**
 * F5: one order per lab/radiology test, whatever it came from (OPD token now,
 * IPD/ER admissions later). The bill keeps the charge line; the lab works here.
 * Fixes LocalPro's "lab orders in three places" (handover 11.2).
 */
const resultSchema = new Schema(
  {
    key: { type: String, required: true },
    name: { type: String, required: true },
    unit: String,
    /** Section title row ("PHYSICAL EXAMINATION"), no value. */
    heading: Boolean,
    value: String,
    range: String, // printed range used at the time
    flag: { type: String, enum: ['', 'H', 'L', 'A'], default: '' },
    critical: { type: Boolean, default: false },
  },
  { _id: false },
);

const diagnosticOrderSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    labNumber: { type: Number, required: true },
    source: {
      kind: { type: String, enum: ['token', 'admission'], required: true },
      id: { type: Schema.Types.ObjectId, required: true },
      lineId: { type: Schema.Types.ObjectId, required: true },
      label: String, // "Token #004" / "ADM-0001"
    },
    patientId: { type: Schema.Types.ObjectId, ref: 'Patient', required: true },
    patientSnapshot: { name: String, mrNumber: Number, age: Number, ageUnit: String, gender: String, guardian: String },
    serviceId: { type: Schema.Types.ObjectId, ref: 'Service', required: true },
    testName: { type: String, required: true },
    category: { type: String, enum: ['lab', 'radiology'], required: true },
    reportFormat: { type: String, enum: ['numeric', 'narrative'], default: 'numeric' },
    orderedByDoctorId: { type: Schema.Types.ObjectId, ref: 'Doctor' },
    priority: { type: String, enum: ['routine', 'stat'], default: 'routine' },
    status: { type: String, enum: ORDER_STATUSES, default: 'pending' },
    sampleCollectedAt: Date,
    sampleCollectedByName: String,
    /** Phase 9: sample reached the lab bench. */
    sampleReceivedAt: Date,
    sampleReceivedByName: String,
    /** Narrative: measurement grid (Echo LVEF, ECG rate…). */
    measurements: { type: [{ label: String, value: String, unit: String, _id: false }], default: [] },
    /** Critical result: who was told, when. */
    criticalNote: String,
    verifiedById: Schema.Types.ObjectId,
    verifiedByName: String,
    verifiedAt: Date,
    results: { type: [resultSchema], default: [] },
    /** Narrative reports (X-Ray, USG…): findings + impression. */
    findings: String,
    impression: String,
    remarks: String,
    enteredBy: { type: Schema.Types.ObjectId, ref: 'User' },
    enteredByName: String,
    reportedAt: Date,
  },
  { timestamps: true },
);
diagnosticOrderSchema.index({ businessId: 1, branchId: 1, status: 1, createdAt: -1 });
diagnosticOrderSchema.index({ businessId: 1, 'source.id': 1 });
diagnosticOrderSchema.index({ businessId: 1, patientId: 1, createdAt: -1 });
diagnosticOrderSchema.index({ businessId: 1, labNumber: 1 }, { unique: true });

export interface LabResult {
  key: string;
  name: string;
  unit?: string;
  heading?: boolean;
  value?: string;
  range?: string;
  flag: LabFlag;
  critical?: boolean;
}
export interface DiagnosticOrderDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  branchId: mongoose.Types.ObjectId;
  labNumber: number;
  source: { kind: 'token' | 'admission'; id: mongoose.Types.ObjectId; lineId: mongoose.Types.ObjectId; label?: string };
  patientId: mongoose.Types.ObjectId;
  patientSnapshot: { name: string; mrNumber: number; age?: number; ageUnit?: string; gender?: string; guardian?: string };
  serviceId: mongoose.Types.ObjectId;
  testName: string;
  category: 'lab' | 'radiology';
  reportFormat: 'numeric' | 'narrative';
  orderedByDoctorId?: mongoose.Types.ObjectId;
  priority: 'routine' | 'stat';
  status: OrderStatus;
  sampleCollectedAt?: Date;
  sampleCollectedByName?: string;
  sampleReceivedAt?: Date;
  sampleReceivedByName?: string;
  measurements: { label: string; value?: string; unit?: string }[];
  criticalNote?: string;
  verifiedById?: mongoose.Types.ObjectId;
  verifiedByName?: string;
  verifiedAt?: Date;
  results: LabResult[];
  findings?: string;
  impression?: string;
  remarks?: string;
  enteredBy?: mongoose.Types.ObjectId;
  enteredByName?: string;
  reportedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}
export const DiagnosticOrder: Model<DiagnosticOrderDoc> = defineModel<DiagnosticOrderDoc>('DiagnosticOrder', diagnosticOrderSchema);
