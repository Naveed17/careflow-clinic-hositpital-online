import mongoose, { Schema, type Model } from 'mongoose';
import { defineModel } from './_model';

export const GUARDIAN_RELATIONS = ['S/O', 'D/O', 'W/O', 'B/O'] as const;
export type GuardianRelation = (typeof GUARDIAN_RELATIONS)[number];

/**
 * Patient (or "Customer" in a medical store). Business-wide, not per branch.
 * Fields from handover 6.1. Families share one phone, so phone is NOT unique.
 */
const patientSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    mrNumber: { type: Number, required: true },
    name: { type: String, required: true, trim: true },
    guardianRelation: { type: String, enum: GUARDIAN_RELATIONS },
    guardianName: { type: String, trim: true },
    gender: { type: String, enum: ['male', 'female', 'other'] },
    age: { type: Number, min: 0, max: 150 },
    ageUnit: { type: String, enum: ['years', 'months', 'days'], default: 'years' },
    dob: Date,
    phone: { type: String, trim: true },
    whatsapp: { type: String, trim: true },
    cnic: { type: String, trim: true },
    address: String,
    city: String,
    bloodGroup: String,
    medical: {
      allergies: String,
      chronicConditions: String,
    },
    emergencyContact: { name: String, phone: String },
    /** Khata: positive = patient owes the hospital. Changed only through money routes. */
    credit: { currentBalance: { type: Number, default: 0 } },
    photoUrl: String,
    tags: { type: [String], default: [] },
    notes: String,
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    isDeleted: { type: Boolean, default: false },
  },
  { timestamps: true },
);
patientSchema.index({ businessId: 1, mrNumber: 1 }, { unique: true });
patientSchema.index({ businessId: 1, phone: 1 });
patientSchema.index({ businessId: 1, cnic: 1 });
patientSchema.index({ businessId: 1, name: 1 });

export interface PatientDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  mrNumber: number;
  name: string;
  guardianRelation?: GuardianRelation;
  guardianName?: string;
  gender?: 'male' | 'female' | 'other';
  age?: number;
  ageUnit?: 'years' | 'months' | 'days';
  dob?: Date;
  phone?: string;
  whatsapp?: string;
  cnic?: string;
  address?: string;
  city?: string;
  bloodGroup?: string;
  medical?: { allergies?: string; chronicConditions?: string };
  emergencyContact?: { name?: string; phone?: string };
  credit: { currentBalance: number };
  photoUrl?: string;
  tags: string[];
  notes?: string;
  createdBy?: mongoose.Types.ObjectId;
  isDeleted: boolean;
  createdAt: Date;
  updatedAt: Date;
}
export const Patient: Model<PatientDoc> = defineModel<PatientDoc>('Patient', patientSchema);
