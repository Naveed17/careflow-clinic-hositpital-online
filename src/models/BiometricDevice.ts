import mongoose, { Schema, type Model } from 'mongoose';
import { defineModel } from './_model';

/**
 * Attendance machine that pushes punches to the server itself (ZKTeco "ADMS" /
 * push protocol, used by AMT and most ZK-based machines). The serial number is
 * how the machine says who it is; only registered serials are accepted.
 */
const biometricDeviceSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    name: { type: String, required: true, trim: true },
    serialNumber: { type: String, required: true, trim: true, uppercase: true },
    isActive: { type: Boolean, default: true },
    lastSeenAt: Date,
    lastIp: String,
    lastPunchAt: Date,
    punchesReceived: { type: Number, default: 0 },
    /** Last ATTLOG stamp the machine sent; given back so it only sends newer punches. */
    attlogStamp: String,
    firmware: String,
    /** Turn punches into attendance by itself (after each punch, and every 15 minutes). */
    autoMark: { type: Boolean, default: true },
    lastAutoMarkAt: Date,
  },
  { timestamps: true },
);
biometricDeviceSchema.index({ serialNumber: 1 }, { unique: true });
biometricDeviceSchema.index({ businessId: 1 });

export interface BiometricDeviceDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  branchId: mongoose.Types.ObjectId;
  name: string;
  serialNumber: string;
  isActive: boolean;
  lastSeenAt?: Date;
  lastIp?: string;
  lastPunchAt?: Date;
  punchesReceived: number;
  attlogStamp?: string;
  firmware?: string;
  autoMark?: boolean;
  lastAutoMarkAt?: Date;
}
export const BiometricDevice: Model<BiometricDeviceDoc> = defineModel<BiometricDeviceDoc>('BiometricDevice', biometricDeviceSchema);
