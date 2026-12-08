import mongoose, { Schema, type Model } from 'mongoose';
import type { CommissionRules } from '@/lib/commission';
import { defineModel } from './_model';

/**
 * Doctor = CareFlow profile + weekly schedule, plus LocalPro's PMDC, signature,
 * owner flag and (later) commission rules. A doctor may or may not have a login
 * (`userId`): visiting consultants often don't.
 */
const scheduleSchema = new Schema(
  {
    dayOfWeek: { type: Number, min: 0, max: 6, required: true }, // 0 = Sunday
    startTime: { type: String, required: true }, // HH:MM
    endTime: { type: String, required: true },
  },
  { _id: false },
);

const doctorSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    /** Empty = works in every branch. */
    branchIds: { type: [Schema.Types.ObjectId], ref: 'Branch', default: [] },
    userId: { type: Schema.Types.ObjectId, ref: 'User' },
    name: { type: String, required: true, trim: true },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department' },
    specialization: String,
    qualification: String,
    pmdcNumber: String,
    phone: String,
    room: String, // shown on the TV display and in the announcement
    consultationFee: { type: Number, default: 0, min: 0 },
    /** Owner doctors earn no commission share (handover 6.11). */
    isOwner: { type: Boolean, default: false },
    /** Share partner only (e.g. X-Ray operator): earns test shares, never shown as an OPD / IPD doctor. */
    shareOnly: { type: Boolean, default: false },
    avatar: String,
    signatureUrl: String,
    schedule: { type: [scheduleSchema], default: [] },
    /** Commission rule per category (handover 6.11): { opd: { type: 'percent', value: 50 }, … }. */
    commission: { type: Schema.Types.Mixed, default: () => ({}) },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);
doctorSchema.index({ businessId: 1, isActive: 1, name: 1 });

export interface DoctorDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  branchIds: mongoose.Types.ObjectId[];
  userId?: mongoose.Types.ObjectId;
  name: string;
  departmentId?: mongoose.Types.ObjectId;
  specialization?: string;
  qualification?: string;
  pmdcNumber?: string;
  phone?: string;
  room?: string;
  consultationFee: number;
  isOwner: boolean;
  shareOnly?: boolean;
  avatar?: string;
  signatureUrl?: string;
  schedule: { dayOfWeek: number; startTime: string; endTime: string }[];
  commission?: CommissionRules;
  isActive: boolean;
}
export const Doctor: Model<DoctorDoc> = defineModel<DoctorDoc>('Doctor', doctorSchema);
