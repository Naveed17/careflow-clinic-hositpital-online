import mongoose, { Schema, type Model } from 'mongoose';
import { defineModel } from './_model';

/**
 * Dialysis (handover phase 8): a patient's recurring slot on a chair / machine
 * (e.g. Mon-Wed-Fri 08:00) and the sessions made from it.
 */
const scheduleSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, required: true },
    branchId: { type: Schema.Types.ObjectId, required: true },
    patientId: { type: Schema.Types.ObjectId, ref: 'Patient', required: true },
    patientName: String,
    mrNumber: Number,
    chairId: { type: Schema.Types.ObjectId, ref: 'OtRoom', required: true },
    chairName: String,
    days: { type: [Number], required: true }, // 0 = Sunday
    time: { type: String, required: true }, // HH:MM
    durationMin: { type: Number, default: 240 },
    payer: { type: { type: String, enum: ['cash', 'govt_card'], default: 'cash' }, cnic: String },
    note: String,
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);
scheduleSchema.index({ businessId: 1, branchId: 1, isActive: 1 });

export interface DialysisScheduleDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  branchId: mongoose.Types.ObjectId;
  patientId: mongoose.Types.ObjectId;
  patientName?: string;
  mrNumber?: number;
  chairId: mongoose.Types.ObjectId;
  chairName?: string;
  days: number[];
  time: string;
  durationMin: number;
  payer: { type: 'cash' | 'govt_card'; cnic?: string };
  note?: string;
  isActive: boolean;
}
export const DialysisSchedule: Model<DialysisScheduleDoc> = defineModel<DialysisScheduleDoc>('DialysisSchedule', scheduleSchema);

const sessionSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, required: true },
    branchId: { type: Schema.Types.ObjectId, required: true },
    scheduleId: { type: Schema.Types.ObjectId, ref: 'DialysisSchedule' },
    patientId: { type: Schema.Types.ObjectId, ref: 'Patient', required: true },
    patientName: String,
    mrNumber: Number,
    chairId: { type: Schema.Types.ObjectId, ref: 'OtRoom', required: true },
    chairName: String,
    date: { type: String, required: true },
    time: { type: String, required: true },
    status: { type: String, enum: ['scheduled', 'done', 'missed', 'cancelled'], default: 'scheduled' },
    preWeight: Number,
    postWeight: Number,
    preBp: String,
    postBp: String,
    ufVolumeMl: Number,
    dialyzerId: String, // label on the dialyzer
    dialyzerUse: Number, // 1 = new
    kit: String,
    notes: String,
    reason: String,
    tokenId: { type: Schema.Types.ObjectId, ref: 'Token' },
    tokenLabel: String,
    doneByName: String,
    doneAt: Date,
  },
  { timestamps: true },
);
sessionSchema.index({ businessId: 1, branchId: 1, date: 1 });
sessionSchema.index({ scheduleId: 1, date: 1 }, { unique: true, partialFilterExpression: { scheduleId: { $exists: true } } });
sessionSchema.index({ businessId: 1, patientId: 1, date: -1 });

export interface DialysisSessionDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  branchId: mongoose.Types.ObjectId;
  scheduleId?: mongoose.Types.ObjectId;
  patientId: mongoose.Types.ObjectId;
  patientName?: string;
  mrNumber?: number;
  chairId: mongoose.Types.ObjectId;
  chairName?: string;
  date: string;
  time: string;
  status: 'scheduled' | 'done' | 'missed' | 'cancelled';
  preWeight?: number;
  postWeight?: number;
  preBp?: string;
  postBp?: string;
  ufVolumeMl?: number;
  dialyzerId?: string;
  dialyzerUse?: number;
  kit?: string;
  notes?: string;
  reason?: string;
  tokenId?: mongoose.Types.ObjectId;
  tokenLabel?: string;
  doneByName?: string;
  doneAt?: Date;
}
export const DialysisSession: Model<DialysisSessionDoc> = defineModel<DialysisSessionDoc>('DialysisSession', sessionSchema);
