import mongoose, { Schema, type Model } from 'mongoose';
import { defineModel } from './_model';
import { medicineSchema, type MedicineLine } from './Prescription';

/** A doctor's saved medicine set, e.g. "Fever adult" (handover 6.3). */
const templateSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true },
    name: { type: String, required: true, trim: true },
    diagnosis: String,
    advice: String,
    medicines: { type: [medicineSchema], default: [] },
  },
  { timestamps: true },
);
templateSchema.index({ businessId: 1, doctorId: 1, name: 1 }, { unique: true });

export interface PrescriptionTemplateDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  doctorId: mongoose.Types.ObjectId;
  name: string;
  diagnosis?: string;
  advice?: string;
  medicines: MedicineLine[];
}
export const PrescriptionTemplate: Model<PrescriptionTemplateDoc> = defineModel<PrescriptionTemplateDoc>('PrescriptionTemplate', templateSchema);
