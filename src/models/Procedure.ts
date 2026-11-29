import mongoose, { Schema, type Model } from 'mongoose';
import { defineModel } from './_model';

/** Rooms / chairs where procedures happen (OT 1, Minor OT, Dialysis chair 2…). */
const otRoomSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    name: { type: String, required: true, trim: true },
    unit: { type: String, enum: ['ot', 'minor_ot', 'cath_lab', 'dialysis', 'derm'], default: 'ot' },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);
otRoomSchema.index({ businessId: 1, branchId: 1, name: 1 }, { unique: true });

/**
 * F4 procedure engine: one record for OT now, and Minor OT / Cath Lab /
 * Dialysis / Derm later (handover 12, Phase 8). Completed → one charge line on
 * the admission; cancelled → nothing billed.
 */
const procedureSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    unit: { type: String, enum: ['ot', 'minor_ot', 'cath_lab', 'dialysis', 'derm'], default: 'ot' },
    roomId: { type: Schema.Types.ObjectId, ref: 'OtRoom', required: true },
    roomName: String,
    /** Billed to an admission (IPD / ER) or, for Minor OT / Derm / day cases, to an OPD token (phase 8). */
    admissionId: { type: Schema.Types.ObjectId, ref: 'Admission' },
    tokenId: { type: Schema.Types.ObjectId, ref: 'Token' },
    admissionLabel: String,
    patientId: { type: Schema.Types.ObjectId, ref: 'Patient', required: true },
    patientName: String,
    surgeonId: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true },
    surgeonName: String,
    /** Phase 8: anaesthetist, assistant, scrub nurse… each with a commission. */
    team: { type: [{ role: String, doctorId: Schema.Types.ObjectId, name: String, fee: { type: Number, default: 0 }, _id: false }], default: [] },
    anaesthesia: { type: String, enum: ['general', 'spinal', 'epidural', 'local', 'sedation', 'none'] },
    /** Operative note. */
    operative: { findings: String, procedureDone: String, complications: String, bloodLoss: String, postOpPlan: String },
    /** Implants / consumables (stents, plates, mesh…), billed on completion. */
    implants: { type: [{ name: String, serial: String, lot: String, quantity: Number, price: Number, _id: false }], default: [] },
    completedByName: String,
    name: { type: String, required: true, trim: true }, // procedure name
    scheduledAt: { type: Date, required: true },
    durationMin: { type: Number, default: 60 },
    status: { type: String, enum: ['booked', 'completed', 'cancelled'], default: 'booked' },
    charge: { type: Number, required: true, min: 0 },
    startedAt: Date,
    endedAt: Date,
    notes: String,
    cancelReason: String,
    chargeLineId: { type: Schema.Types.ObjectId },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);
procedureSchema.index({ businessId: 1, branchId: 1, scheduledAt: 1 });
procedureSchema.index({ businessId: 1, admissionId: 1 });

export interface OtRoomDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  branchId: mongoose.Types.ObjectId;
  name: string;
  unit: string;
  isActive: boolean;
}
export interface ProcedureDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  branchId: mongoose.Types.ObjectId;
  unit: string;
  roomId: mongoose.Types.ObjectId;
  roomName?: string;
  admissionId?: mongoose.Types.ObjectId;
  tokenId?: mongoose.Types.ObjectId;
  admissionLabel?: string;
  patientId: mongoose.Types.ObjectId;
  patientName?: string;
  surgeonId: mongoose.Types.ObjectId;
  surgeonName?: string;
  team: { role?: string; doctorId?: mongoose.Types.ObjectId; name?: string; fee?: number }[];
  anaesthesia?: string;
  operative?: { findings?: string; procedureDone?: string; complications?: string; bloodLoss?: string; postOpPlan?: string };
  implants: { name: string; serial?: string; lot?: string; quantity?: number; price?: number }[];
  completedByName?: string;
  name: string;
  scheduledAt: Date;
  durationMin: number;
  status: 'booked' | 'completed' | 'cancelled';
  charge: number;
  startedAt?: Date;
  endedAt?: Date;
  notes?: string;
  cancelReason?: string;
  chargeLineId?: mongoose.Types.ObjectId;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
}
export const OtRoom: Model<OtRoomDoc> = defineModel<OtRoomDoc>('OtRoom', otRoomSchema);
export const Procedure: Model<ProcedureDoc> = defineModel<ProcedureDoc>('Procedure', procedureSchema);
