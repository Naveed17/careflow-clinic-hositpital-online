import mongoose, { Schema, type Model } from 'mongoose';
import { defineModel } from './_model';
import type { LabParameter } from '@/lib/lab';

const rangeSchema = new Schema({ low: Number, high: Number }, { _id: false });
const bandSchema = new Schema(
  { label: String, gender: { type: String, enum: ['', 'male', 'female'], default: '' }, ageFrom: Number, ageTo: Number, ageUnit: { type: String, enum: ['days', 'months', 'years'], default: 'years' }, low: Number, high: Number },
  { _id: false },
);
const parameterSchema = new Schema(
  {
    key: { type: String, required: true },
    name: { type: String, required: true },
    unit: String,
    input: { type: String, enum: ['number', 'text', 'heading'], default: 'number' },
    options: { type: [String], default: undefined },
    bands: { type: [bandSchema], default: undefined },
    normalText: String,
    rangeLabel: String,
    ranges: { all: rangeSchema, male: rangeSchema, female: rangeSchema, child: rangeSchema },
    /** Phase 9: outside this the value is CRITICAL (call the doctor). */
    critical: rangeSchema,
  },
  { _id: false },
);

export const SERVICE_CATEGORIES = ['lab', 'radiology', 'procedure', 'other'] as const;
export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number];

/**
 * Service catalogue (X-Ray, ECG, CBC...). Added to OPD tokens now, and to
 * admissions later. Lab parameters/ranges come with the lab step (F5).
 */
const serviceSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    name: { type: String, required: true, trim: true },
    shortName: String,
    category: { type: String, enum: SERVICE_CATEGORIES, default: 'other' },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department' },
    price: { type: Number, required: true, min: 0 },
    /** Doctor who earns the diagnostics share, e.g. the radiologist (handover 6.11). */
    earningDoctorId: { type: Schema.Types.ObjectId, ref: 'Doctor' },
    /**
     * Share on THIS test for whoever performs it (e.g. Dr Ahsen: ECG 30%, Echo 50%).
     * Empty = that person's own Diagnostics rate.
     */
    share: { type: { type: String, enum: ['percent', 'fixed'] }, value: Number },
    /** Lab / radiology only (handover 6.4). */
    reportFormat: { type: String, enum: ['numeric', 'narrative'], default: 'numeric' },
    specimen: String,
    /** Printed under the test name, e.g. "Spectrophotometric". */
    method: String,
    /** Fixed text printed under the results (interpretation, notes). */
    reportNote: String,
    /** Phase 9: narrative template (xray, echo, ecg, usg, ctg). */
    narrativeType: String,
    turnaroundHours: Number,
    inHouse: { type: Boolean, default: true },
    parameters: { type: [parameterSchema], default: [] },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);
serviceSchema.index({ businessId: 1, name: 1 }, { unique: true });

export interface ServiceDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  name: string;
  shortName?: string;
  category: ServiceCategory;
  departmentId?: mongoose.Types.ObjectId;
  price: number;
  earningDoctorId?: mongoose.Types.ObjectId;
  share?: { type?: 'percent' | 'fixed'; value?: number };
  reportFormat: 'numeric' | 'narrative';
  specimen?: string;
  method?: string;
  reportNote?: string;
  narrativeType?: string;
  turnaroundHours?: number;
  inHouse: boolean;
  parameters: LabParameter[];
  isActive: boolean;
}
export const Service: Model<ServiceDoc> = defineModel<ServiceDoc>('Service', serviceSchema);
