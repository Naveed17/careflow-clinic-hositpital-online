import mongoose, { Schema, type Model } from 'mongoose';
import { defineModel } from './_model';

/**
 * Doctor Panel consultation for one OPD token (handover 6.3): vitals, notes,
 * medicines, tests, advice, follow-up, referral. One per token.
 */
export const medicineSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    dosage: String, // 1-0-1, 1 Tab BD, SOS…
    duration: String, // 5 Days
    instructions: String, // After meals
    urdu: String, // printed Urdu line, e.g. "صبح، شام · کھانے کے بعد · 5 دن"
  },
  { _id: false },
);

const prescriptionSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    tokenId: { type: Schema.Types.ObjectId, ref: 'Token', required: true },
    patientId: { type: Schema.Types.ObjectId, ref: 'Patient', required: true },
    doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true },
    vitals: {
      bp: String,
      pulse: Number,
      temp: Number,
      weight: Number,
      height: Number,
      spo2: Number,
      sugar: Number,
    },
    complaint: String,
    diagnosis: String,
    notes: String,
    advice: String,
    medicines: { type: [medicineSchema], default: [] },
    /** Tests ordered here are added to the token bill (and the lab queue). */
    testsOrdered: { type: [{ serviceId: Schema.Types.ObjectId, name: String }], default: [] },
    followUpDate: String, // YYYY-MM-DD
    referral: String,
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);
prescriptionSchema.index({ businessId: 1, tokenId: 1 }, { unique: true });
prescriptionSchema.index({ businessId: 1, patientId: 1, createdAt: -1 });

export interface MedicineLine {
  name: string;
  dosage?: string;
  duration?: string;
  instructions?: string;
  urdu?: string;
}
export interface PrescriptionDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  branchId: mongoose.Types.ObjectId;
  tokenId: mongoose.Types.ObjectId;
  patientId: mongoose.Types.ObjectId;
  doctorId: mongoose.Types.ObjectId;
  vitals?: { bp?: string; pulse?: number; temp?: number; weight?: number; height?: number; spo2?: number; sugar?: number };
  complaint?: string;
  diagnosis?: string;
  notes?: string;
  advice?: string;
  medicines: MedicineLine[];
  testsOrdered: { serviceId: mongoose.Types.ObjectId; name: string }[];
  followUpDate?: string;
  referral?: string;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}
export const Prescription: Model<PrescriptionDoc> = defineModel<PrescriptionDoc>('Prescription', prescriptionSchema);
