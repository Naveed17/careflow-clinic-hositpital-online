import mongoose, { Schema, type Model } from 'mongoose';
import { ATTENDANCE_STATUSES, DUTY_SHIFTS, LEAVE_TYPES, type AttendanceStatus, type DutyShift, type LeaveType } from '@/lib/hr';
import { PAYMENT_METHODS } from '@/lib/money';
import { defineModel } from './_model';

/** Staff / HR (handover 6.13): records, attendance, duty roster, leave, advances, payroll. */
const staffSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch' },
    userId: { type: Schema.Types.ObjectId, ref: 'User' },
    name: { type: String, required: true, trim: true },
    designation: { type: String, trim: true }, // Nurse, Ward boy, Receptionist…
    phone: String,
    cnic: String,
    address: String,
    joinDate: String,
    salary: { type: Number, default: 0, min: 0 },
    defaultShift: { type: String, enum: DUTY_SHIFTS, default: 'morning' },
    /** Phase 11: enrolment number on the biometric device. */
    deviceUserId: { type: String, trim: true },
    /** Rs per overtime hour (0 = overtime not paid). */
    overtimeRate: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);
staffSchema.index({ businessId: 1, isActive: 1, name: 1 });
staffSchema.index({ businessId: 1, deviceUserId: 1 });

export interface StaffDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  branchId?: mongoose.Types.ObjectId;
  userId?: mongoose.Types.ObjectId;
  name: string;
  designation?: string;
  phone?: string;
  cnic?: string;
  address?: string;
  joinDate?: string;
  salary: number;
  defaultShift: DutyShift;
  deviceUserId?: string;
  overtimeRate?: number;
  isActive: boolean;
}
export const Staff: Model<StaffDoc> = defineModel<StaffDoc>('Staff', staffSchema);

const attendanceSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, required: true },
    staffId: { type: Schema.Types.ObjectId, ref: 'Staff', required: true },
    date: { type: String, required: true },
    status: { type: String, enum: ATTENDANCE_STATUSES, required: true },
    timeIn: String,
    timeOut: String,
    note: String,
    byName: String,
    /** Phase 11: from the device or marked by hand. Hand marks are never overwritten by an import. */
    source: { type: String, enum: ['manual', 'biometric'], default: 'manual' },
    lateMinutes: Number,
    overtimeMinutes: Number,
  },
  { timestamps: true },
);
attendanceSchema.index({ businessId: 1, staffId: 1, date: 1 }, { unique: true });
attendanceSchema.index({ businessId: 1, date: 1 });

export interface AttendanceDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  staffId: mongoose.Types.ObjectId;
  date: string;
  status: AttendanceStatus;
  timeIn?: string;
  timeOut?: string;
  note?: string;
  byName?: string;
  source?: 'manual' | 'biometric';
  lateMinutes?: number;
  overtimeMinutes?: number;
}
export const Attendance: Model<AttendanceDoc> = defineModel<AttendanceDoc>('Attendance', attendanceSchema);

const rosterSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, required: true },
    staffId: { type: Schema.Types.ObjectId, ref: 'Staff', required: true },
    date: { type: String, required: true },
    shift: { type: String, enum: DUTY_SHIFTS, required: true },
  },
  { timestamps: true },
);
rosterSchema.index({ businessId: 1, staffId: 1, date: 1 }, { unique: true });
rosterSchema.index({ businessId: 1, date: 1 });

export interface RosterDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  staffId: mongoose.Types.ObjectId;
  date: string;
  shift: DutyShift;
}
export const DutyRoster: Model<RosterDoc> = defineModel<RosterDoc>('DutyRoster', rosterSchema);

const leaveSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, required: true },
    staffId: { type: Schema.Types.ObjectId, ref: 'Staff', required: true },
    staffName: String,
    from: { type: String, required: true },
    to: { type: String, required: true },
    days: Number,
    type: { type: String, enum: LEAVE_TYPES, required: true },
    reason: String,
    status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
    decidedByName: String,
    decidedAt: Date,
  },
  { timestamps: true },
);
leaveSchema.index({ businessId: 1, status: 1, from: -1 });

export interface LeaveDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  staffId: mongoose.Types.ObjectId;
  staffName?: string;
  from: string;
  to: string;
  days?: number;
  type: LeaveType;
  reason?: string;
  status: 'pending' | 'approved' | 'rejected';
  decidedByName?: string;
  decidedAt?: Date;
}
export const LeaveRequest: Model<LeaveDoc> = defineModel<LeaveDoc>('LeaveRequest', leaveSchema);

const advanceSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, required: true },
    staffId: { type: Schema.Types.ObjectId, ref: 'Staff', required: true },
    staffName: String,
    date: { type: String, required: true },
    amount: { type: Number, required: true, min: 1 },
    recovered: { type: Number, default: 0 },
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    note: String,
    byName: String,
  },
  { timestamps: true },
);
advanceSchema.index({ businessId: 1, staffId: 1, date: 1 });

export interface AdvanceDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  staffId: mongoose.Types.ObjectId;
  staffName?: string;
  date: string;
  amount: number;
  recovered: number;
  method: string;
  note?: string;
  byName?: string;
}
export const StaffAdvance: Model<AdvanceDoc> = defineModel<AdvanceDoc>('StaffAdvance', advanceSchema);

const payrollSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, required: true },
    staffId: { type: Schema.Types.ObjectId, ref: 'Staff', required: true },
    staffName: String,
    designation: String,
    month: { type: String, required: true }, // YYYY-MM
    baseSalary: Number,
    daysInMonth: Number,
    present: Number,
    absent: Number,
    halfDays: Number,
    leaveDays: Number,
    unpaidLeaveDays: Number,
    unpaidDays: Number,
    absentDeduction: Number,
    allowance: { type: Number, default: 0 },
    bonus: { type: Number, default: 0 },
    otherDeduction: { type: Number, default: 0 },
    advanceDeduction: { type: Number, default: 0 },
    lateCount: Number,
    lateDays: Number,
    overtimeMinutes: Number,
    overtimePay: { type: Number, default: 0 },
    gross: Number,
    net: Number,
    status: { type: String, enum: ['draft', 'paid'], default: 'draft' },
    method: { type: String, enum: PAYMENT_METHODS },
    paidAt: Date,
    paidByName: String,
    note: String,
  },
  { timestamps: true },
);
payrollSchema.index({ businessId: 1, staffId: 1, month: 1 }, { unique: true });

export interface PayrollDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  staffId: mongoose.Types.ObjectId;
  staffName?: string;
  designation?: string;
  month: string;
  baseSalary: number;
  daysInMonth: number;
  present: number;
  absent: number;
  halfDays: number;
  leaveDays: number;
  unpaidLeaveDays: number;
  unpaidDays: number;
  absentDeduction: number;
  allowance: number;
  bonus: number;
  otherDeduction: number;
  advanceDeduction: number;
  lateCount?: number;
  lateDays?: number;
  overtimeMinutes?: number;
  overtimePay?: number;
  gross: number;
  net: number;
  status: 'draft' | 'paid';
  method?: string;
  paidAt?: Date;
  paidByName?: string;
  note?: string;
}
export const Payroll: Model<PayrollDoc> = defineModel<PayrollDoc>('Payroll', payrollSchema);

/** Raw punches imported from the biometric device (phase 11). */
const punchSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, required: true },
    branchId: { type: Schema.Types.ObjectId, required: true },
    deviceUserId: { type: String, required: true },
    staffId: { type: Schema.Types.ObjectId, ref: 'Staff' },
    at: { type: String, required: true }, // PKT "YYYY-MM-DDTHH:MM"
    batchId: String,
  },
  { timestamps: true },
);
punchSchema.index({ businessId: 1, deviceUserId: 1, at: 1 }, { unique: true });
punchSchema.index({ businessId: 1, staffId: 1, at: 1 });

export interface PunchDoc {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  branchId: mongoose.Types.ObjectId;
  deviceUserId: string;
  staffId?: mongoose.Types.ObjectId;
  at: string;
  batchId?: string;
}
export const Punch: Model<PunchDoc> = defineModel<PunchDoc>('Punch', punchSchema);
