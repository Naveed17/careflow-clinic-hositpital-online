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
    /** Not set while the doctor's request waits for OT to schedule it. */
    roomId: { type: Schema.Types.ObjectId, ref: 'OtRoom' },
    roomName: String,
    /**
     * Billed to an admission (IPD / ER) or, for Minor OT / Derm / day cases, to an OPD token (phase 8).
     * Neither set on a booked case = booked before admission; it links itself when the patient is admitted.
     */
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
    /** Doctor panel request (advised in OPD), waiting for OT to schedule. */
    request: {
      sourceTokenId: { type: Schema.Types.ObjectId, ref: 'Token' },
      doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor' },
      doctorName: String,
      urgency: { type: String, enum: ['elective', 'urgent', 'emergency'] },
      preferredDate: String,
      stay: { type: String, enum: ['day_case', 'admission'] },
      estimate: Number,
      notes: String,
      at: Date,
    },
    reschedules: { type: [{ from: Date, to: Date, roomName: String, reason: String, byName: String, at: Date, _id: false }], default: [] },
    name: { type: String, required: true, trim: true }, // procedure name
    scheduledAt: { type: Date },
    durationMin: { type: Number, default: 60 },
    status: { type: String, enum: ['requested', 'booked', 'completed', 'cancelled'], default: 'booked' },
    charge: { type: Number, default: 0, min: 0 },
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
procedureSchema.index({ businessId: 1, patientId: 1, status: 1 });
procedureSchema.index({ businessId: 1, branchId: 1, status: 1 });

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
  roomId?: mongoose.Types.ObjectId;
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
  request?: {
    sourceTokenId?: mongoose.Types.ObjectId;
    doctorId?: mongoose.Types.ObjectId;
    doctorName?: string;
    urgency?: 'elective' | 'urgent' | 'emergency';
    preferredDate?: string;
    stay?: 'day_case' | 'admission';
    estimate?: number;
    notes?: string;
    at?: Date;
  };
  reschedules: { from?: Date; to?: Date; roomName?: string; reason?: string; byName?: string; at?: Date }[];
  name: string;
  /** Set once booked (requests have none). */
  scheduledAt: Date;
  durationMin: number;
  status: 'requested' | 'booked' | 'completed' | 'cancelled';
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
