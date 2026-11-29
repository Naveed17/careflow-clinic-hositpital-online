import mongoose, { Schema, type Model } from 'mongoose';
import { FREQUENCIES, GIVE_STATUSES, type Frequency, type GiveStatus } from '@/lib/nursing';
import { defineModel } from './_model';

/**
 * Nursing station (handover phase 7). Kept out of the Admission document so
 * long stays don't grow it without limit.
 */

/** Intake / output entry, doctor round note or nursing note. */
const recordSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, required: true },
    branchId: { type: Schema.Types.ObjectId, required: true },
    admissionId: { type: Schema.Types.ObjectId, ref: 'Admission', required: true },
    type: { type: String, enum: ['io', 'round', 'note'], required: true },
    at: { type: Date, default: Date.now },
    // io
    direction: { type: String, enum: ['intake', 'output'] },
    route: String,
    amountMl: Number,
    // round
    doctorId: Schema.Types.ObjectId,
    doctorName: String,
    // round + note
    text: String,
    shift: String,
    byId: Schema.Types.ObjectId,
    byName: String,
  },
  { timestamps: true },
);
recordSchema.index({ admissionId: 1, type: 1, at: -1 });

export interface NursingRecordDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  branchId: mongoose.Types.ObjectId;
  admissionId: mongoose.Types.ObjectId;
  type: 'io' | 'round' | 'note';
  at: Date;
  direction?: 'intake' | 'output';
  route?: string;
  amountMl?: number;
  doctorId?: mongoose.Types.ObjectId;
  doctorName?: string;
  text?: string;
  shift?: string;
  byName?: string;
}
export const NursingRecord: Model<NursingRecordDoc> = defineModel<NursingRecordDoc>('NursingRecord', recordSchema);

/** One medicine order on the medication administration record (MAR). */
const giveSchema = new Schema(
  {
    at: { type: Date, default: Date.now },
    /** The scheduled dose this answers (empty for STAT / SOS). */
    slotAt: Date,
    status: { type: String, enum: GIVE_STATUSES, required: true },
    note: String,
    byId: Schema.Types.ObjectId,
    byName: String,
  },
  { _id: true },
);
const medSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, required: true },
    branchId: { type: Schema.Types.ObjectId, required: true },
    admissionId: { type: Schema.Types.ObjectId, ref: 'Admission', required: true },
    drug: { type: String, required: true, trim: true },
    dose: { type: String, required: true, trim: true }, // "500 mg", "1 tab"
    route: { type: String, required: true },
    frequency: { type: String, enum: FREQUENCIES, required: true },
    startAt: { type: Date, default: Date.now },
    stopAt: Date,
    status: { type: String, enum: ['active', 'stopped'], default: 'active' },
    note: String,
    orderedById: Schema.Types.ObjectId,
    orderedByName: String,
    stoppedByName: String,
    administrations: { type: [giveSchema], default: [] },
  },
  { timestamps: true },
);
medSchema.index({ admissionId: 1, status: 1 });
medSchema.index({ businessId: 1, branchId: 1, status: 1 });

export interface MedicationOrderDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  branchId: mongoose.Types.ObjectId;
  admissionId: mongoose.Types.ObjectId;
  drug: string;
  dose: string;
  route: string;
  frequency: Frequency;
  startAt: Date;
  stopAt?: Date;
  status: 'active' | 'stopped';
  note?: string;
  orderedByName?: string;
  stoppedByName?: string;
  administrations: { _id: mongoose.Types.ObjectId; at: Date; slotAt?: Date; status: GiveStatus; note?: string; byName?: string }[];
}
export const MedicationOrder: Model<MedicationOrderDoc> = defineModel<MedicationOrderDoc>('MedicationOrder', medSchema);

/** Ward request to the lab, X-ray or pharmacy against an admission. */
const indentSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, required: true },
    branchId: { type: Schema.Types.ObjectId, required: true },
    admissionId: { type: Schema.Types.ObjectId, ref: 'Admission', required: true },
    admissionLabel: String,
    patientName: String,
    bed: String,
    kind: { type: String, enum: ['lab', 'radiology', 'pharmacy'], required: true },
    items: { type: [{ name: String, quantity: Number, serviceId: Schema.Types.ObjectId, _id: false }], default: [] },
    urgent: { type: Boolean, default: false },
    note: String,
    status: { type: String, enum: ['requested', 'fulfilled', 'cancelled'], default: 'requested' },
    requestedByName: String,
    doneByName: String,
    doneAt: Date,
    /** Pharmacy: ward-sale invoice that supplied it. */
    reference: String,
    cancelReason: String,
  },
  { timestamps: true },
);
indentSchema.index({ businessId: 1, branchId: 1, status: 1, kind: 1 });
indentSchema.index({ admissionId: 1 });

export interface IndentDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  branchId: mongoose.Types.ObjectId;
  admissionId: mongoose.Types.ObjectId;
  admissionLabel?: string;
  patientName?: string;
  bed?: string;
  kind: 'lab' | 'radiology' | 'pharmacy';
  items: { name: string; quantity?: number; serviceId?: mongoose.Types.ObjectId }[];
  urgent: boolean;
  note?: string;
  status: 'requested' | 'fulfilled' | 'cancelled';
  requestedByName?: string;
  doneByName?: string;
  doneAt?: Date;
  reference?: string;
  cancelReason?: string;
  createdAt: Date;
}
export const Indent: Model<IndentDoc> = defineModel<IndentDoc>('Indent', indentSchema);
