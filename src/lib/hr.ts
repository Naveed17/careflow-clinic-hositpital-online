import { rs } from './money';

/** Staff / HR rules (handover 6.13). Pure maths, shared by server and tests. */
export const DUTY_SHIFTS = ['morning', 'evening', 'night', 'off'] as const;
export type DutyShift = (typeof DUTY_SHIFTS)[number];
export const DUTY_SHIFT_LABEL: Record<DutyShift, string> = {
  morning: 'Morning 8–2',
  evening: 'Evening 2–8',
  night: 'Night 8pm–8am',
  off: 'Off',
};

export const ATTENDANCE_STATUSES = ['present', 'late', 'half_day', 'absent', 'leave'] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export const LEAVE_TYPES = ['casual', 'sick', 'annual', 'unpaid'] as const;
export type LeaveType = (typeof LEAVE_TYPES)[number];

export function daysInMonth(month: string): number {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Every YYYY-MM-DD from `from` to `to` (inclusive). */
export function dateRange(from: string, to: string): string[] {
  const out: string[] = [];
  const d = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (d <= end && out.length < 366) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

export interface PayrollInput {
  baseSalary: number;
  month: string;
  /** Unpaid days: absent + ½ per half day + unpaid-leave days. */
  unpaidDays: number;
  allowance?: number;
  bonus?: number;
  otherDeduction?: number;
  /** Open advances the staff member still owes. */
  advanceOutstanding?: number;
  /** How much of the advance to recover this month (default: all, never more than what is left). */
  advanceDeduction?: number;
  /** Phase 11: overtime from the biometric record, already in rupees. */
  overtimePay?: number;
}

export interface PayrollCalc {
  daysInMonth: number;
  perDay: number;
  absentDeduction: number;
  gross: number;
  advanceDeduction: number;
  net: number;
}

/** Salary for the month: base − unpaid days + allowance + bonus − deductions − advance recovery. Never below 0. */
export function calcPayroll(p: PayrollInput): PayrollCalc {
  const dim = daysInMonth(p.month);
  const base = rs(p.baseSalary);
  const perDay = base / dim;
  const absentDeduction = Math.min(base, rs(perDay * Math.max(0, p.unpaidDays)));
  const gross = Math.max(0, base - absentDeduction + rs(p.allowance ?? 0) + rs(p.bonus ?? 0) + rs(p.overtimePay ?? 0) - rs(p.otherDeduction ?? 0));
  const owed = rs(p.advanceOutstanding ?? 0);
  const wanted = p.advanceDeduction === undefined ? owed : rs(p.advanceDeduction);
  const advanceDeduction = Math.max(0, Math.min(wanted, owed, gross));
  return { daysInMonth: dim, perDay: rs(perDay), absentDeduction, gross, advanceDeduction, net: gross - advanceDeduction };
}
