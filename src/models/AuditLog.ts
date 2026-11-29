import mongoose, { Schema, type Model } from 'mongoose';
import { defineModel } from './_model';

/** Append-only. Every update/delete query on this model throws (handover 3.4, rule 11). */
const auditLogSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business' },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch' },
    userId: { type: Schema.Types.ObjectId, ref: 'User' },
    userName: String,
    userRole: String,
    action: { type: String, required: true },
    entity: { type: String, required: true },
    entityId: String,
    entityLabel: String,
    oldValue: Schema.Types.Mixed,
    newValue: Schema.Types.Mixed,
    reason: String,
    at: { type: Date, default: Date.now },
  },
  { versionKey: false },
);
auditLogSchema.index({ businessId: 1, at: -1 });

function blocked(): never {
  throw new Error('Audit log entries cannot be changed or deleted.');
}
for (const op of [
  'updateOne',
  'updateMany',
  'findOneAndUpdate',
  'replaceOne',
  'findOneAndReplace',
  'deleteOne',
  'deleteMany',
  'findOneAndDelete',
] as const) {
  auditLogSchema.pre(op, blocked);
}
auditLogSchema.pre('save', function () {
  if (!this.isNew) blocked();
});

export interface AuditLogDoc {
  _id: mongoose.Types.ObjectId;
  businessId?: mongoose.Types.ObjectId;
  branchId?: mongoose.Types.ObjectId;
  userId?: mongoose.Types.ObjectId;
  userName?: string;
  userRole?: string;
  action: string;
  entity: string;
  entityId?: string;
  entityLabel?: string;
  oldValue?: unknown;
  newValue?: unknown;
  reason?: string;
  at: Date;
}
export const AuditLog: Model<AuditLogDoc> = defineModel<AuditLogDoc>('AuditLog', auditLogSchema);
