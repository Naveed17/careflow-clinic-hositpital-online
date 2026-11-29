import mongoose, { Schema, type Model } from 'mongoose';
import { defineModel } from './_model';

/** CareFlow's appointment statuses, minus the duplicates (CareFlow issue 10). */
export const APPOINTMENT_STATUSES = ['scheduled', 'confirmed', 'checked_in', 'completed', 'cancelled', 'no_show'] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

/**
 * A booked visit. On arrival the counter "checks in": that issues an OPD token
 * of type Appointment and links it here (tokenId). Money is taken on the token.
 */
const appointmentSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    patientId: { type: Schema.Types.ObjectId, ref: 'Patient', required: true },
    patientSnapshot: { name: String, mrNumber: Number, phone: String },
    doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true },
    /** Pakistan date YYYY-MM-DD and HH:MM, so a day's list needs no time-zone maths. */
    date: { type: String, required: true },
    time: { type: String, required: true },
    durationMin: { type: Number, default: 15, min: 5, max: 240 },
    status: { type: String, enum: APPOINTMENT_STATUSES, default: 'scheduled' },
    reason: String,
    notes: String,
    tokenId: { type: Schema.Types.ObjectId, ref: 'Token' },
    cancelReason: String,
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);
appointmentSchema.index({ businessId: 1, branchId: 1, date: 1, doctorId: 1, time: 1 });
appointmentSchema.index({ businessId: 1, patientId: 1, date: -1 });

export interface AppointmentDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  branchId: mongoose.Types.ObjectId;
  patientId: mongoose.Types.ObjectId;
  patientSnapshot: { name: string; mrNumber: number; phone?: string };
  doctorId: mongoose.Types.ObjectId;
  date: string;
  time: string;
  durationMin: number;
  status: AppointmentStatus;
  reason?: string;
  notes?: string;
  tokenId?: mongoose.Types.ObjectId;
  cancelReason?: string;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}
export const Appointment: Model<AppointmentDoc> = defineModel<AppointmentDoc>('Appointment', appointmentSchema);
