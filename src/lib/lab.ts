/**
 * Lab rules shared by server and screens (handover 6.4, Phase 9 basics).
 * Pure functions only.
 */

export interface Range {
  low?: number | null;
  high?: number | null;
}

export interface LabParameter {
  key: string;
  name: string;
  unit?: string;
  /** number → flags from ranges; text → free text (e.g. "Negative"). */
  input: 'number' | 'text';
  /** What a normal text result looks like, e.g. "Negative" or "Nil". */
  normalText?: string;
  /** Printed range when the numbers alone don't say it, e.g. "< 5.0". */
  rangeLabel?: string;
  ranges: { all?: Range; male?: Range; female?: Range; child?: Range };
  /** Phase 9: panic limits; outside them the result is critical. */
  critical?: Range;
}

export type LabFlag = '' | 'H' | 'L' | 'A';

export const ORDER_STATUSES = ['pending', 'processing', 'ready', 'cancelled'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  pending: 'Pending',
  processing: 'Processing',
  ready: 'Ready',
  cancelled: 'Cancelled',
};

/** Under 12 years (or any age in months/days) uses the child range when there is one. */
export function isChild(age?: number | null, unit?: string | null): boolean {
  if (age == null) return false;
  if (unit === 'months' || unit === 'days') return true;
  return age < 12;
}

/** The range that applies to this patient: child → gender → all. */
export function rangeFor(param: Pick<LabParameter, 'ranges'>, patient: { gender?: string | null; age?: number | null; ageUnit?: string | null }): Range | null {
  const r = param.ranges ?? {};
  if (isChild(patient.age, patient.ageUnit) && r.child && (r.child.low != null || r.child.high != null)) return r.child;
  if (patient.gender === 'male' && r.male && (r.male.low != null || r.male.high != null)) return r.male;
  if (patient.gender === 'female' && r.female && (r.female.low != null || r.female.high != null)) return r.female;
  if (r.all && (r.all.low != null || r.all.high != null)) return r.all;
  return null;
}

export function rangeText(param: LabParameter, range: Range | null): string {
  if (param.rangeLabel) return param.rangeLabel;
  if (!range) return param.normalText ?? '';
  if (range.low != null && range.high != null) return `${range.low} – ${range.high}`;
  if (range.low != null) return `> ${range.low}`;
  if (range.high != null) return `< ${range.high}`;
  return '';
}

/** Automatic High / Low flag (handover 6.4). Text results differing from normalText get "A" (abnormal). */
export function flagFor(param: LabParameter, value: string | null | undefined, range: Range | null): LabFlag {
  const v = (value ?? '').trim();
  if (!v) return '';
  if (param.input === 'text') {
    if (param.normalText && v.toLowerCase() !== param.normalText.toLowerCase()) return 'A';
    return '';
  }
  const n = Number(v.replace(/,/g, ''));
  if (!Number.isFinite(n) || !range) return '';
  if (range.low != null && n < range.low) return 'L';
  if (range.high != null && n > range.high) return 'H';
  return '';
}

/** Phase 9: value beyond the panic limits (numbers only). */
export function isCritical(param: Pick<LabParameter, 'input' | 'critical'>, value: string | null | undefined): boolean {
  if (param.input === 'text' || !param.critical) return false;
  const n = Number(String(value ?? '').replace(/,/g, '').trim());
  if (!String(value ?? '').trim() || !Number.isFinite(n)) return false;
  const c = param.critical;
  return (c.low != null && n < c.low) || (c.high != null && n > c.high);
}

/** Turnaround in minutes from order to report (null while not reported). */
export function turnaroundMinutes(o: { createdAt: Date | string; reportedAt?: Date | string | null }): number | null {
  if (!o.reportedAt) return null;
  return Math.max(0, Math.round((+new Date(o.reportedAt) - +new Date(o.createdAt)) / 60000));
}
