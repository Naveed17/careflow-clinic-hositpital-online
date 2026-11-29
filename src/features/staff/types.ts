import type { AttendanceStatus, DutyShift, LeaveType } from '@/lib/hr';

export interface StaffView {
  _id: string;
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

export interface AttendanceRow {
  staffId: string;
  name: string;
  designation?: string;
  shift: DutyShift;
  status: AttendanceStatus | null;
  timeIn?: string;
  timeOut?: string;
  note?: string;
  source?: 'manual' | 'biometric';
  lateMinutes?: number;
  overtimeMinutes?: number;
  deviceUserId?: string;
}

export interface RosterView {
  dates: string[];
  staff: { staffId: string; name: string; designation?: string; shifts: DutyShift[] }[];
}

export interface LeaveView {
  _id: string;
  staffId: string;
  staffName?: string;
  from: string;
  to: string;
  days?: number;
  type: LeaveType;
  reason?: string;
  status: 'pending' | 'approved' | 'rejected';
  decidedByName?: string;
}

export interface AdvanceView {
  _id: string;
  staffId: string;
  staffName?: string;
  date: string;
  amount: number;
  recovered: number;
  method: string;
  note?: string;
  byName?: string;
}

export interface PayrollView {
  _id: string;
  staffId: string;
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
  paidAt?: string;
  paidByName?: string;
  note?: string;
}
