/**
 * Lab rules shared by server and screens (handover 6.4, Phase 9 basics).
 * Pure functions only.
 */

export interface Range {
  low?: number | null;
  high?: number | null;
}

export const AGE_UNITS = ['days', 'months', 'years'] as const;
export type AgeUnit = (typeof AGE_UNITS)[number];

/**
 * An age (and optionally gender) band with its own range, e.g. ESR
 * "Female over 50: 0–30" or Calcium "Newborn 0–3 days: 7–12". Checked before
 * the plain male/female/child ranges; the first band that fits wins.
 */
export interface AgeBand {
  label?: string;
  gender?: '' | 'male' | 'female';
  /** From this age (inclusive). Empty = from birth. */
  ageFrom?: number | null;
  /** Up to this age (not inclusive). Empty = no upper limit. */
  ageTo?: number | null;
  ageUnit: AgeUnit;
  low?: number | null;
  high?: number | null;
}

export interface LabParameter {
  key: string;
  name: string;
  unit?: string;
  /**
   * number → flags from ranges; text → free text or a pick from options
   * (e.g. "Negative"); heading → a section title on the report
   * ("PHYSICAL EXAMINATION"), no result.
   */
  input: 'number' | 'text' | 'heading';
  /** Choices offered for a text result (Positive / Negative / Nil…). */
  options?: string[];
  /** Age/gender bands, checked before ranges. */
  bands?: AgeBand[];
  /** What a normal text result looks like, e.g. "Negative" or "Nil". */
  normalText?: string;
  /** Printed range when the numbers alone don't say it, e.g. "< 5.0". May be several lines ("Desirable < 200
High > 239"). */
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

const DAYS: Record<string, number> = { days: 1, months: 30.4375, years: 365.25 };

/** Age in days (null when not known). Age without a unit counts as years. */
export function ageInDays(age?: number | null, unit?: string | null): number | null {
  if (age == null || !Number.isFinite(age)) return null;
  return age * (DAYS[unit ?? 'years'] ?? DAYS.years);
}

/** First age/gender band that fits the patient, or null. */
export function bandFor(bands: AgeBand[] | undefined, patient: { gender?: string | null; age?: number | null; ageUnit?: string | null }): AgeBand | null {
  if (!bands?.length) return null;
  const days = ageInDays(patient.age, patient.ageUnit);
  for (const b of bands) {
    if (b.low == null && b.high == null) continue;
    if (b.gender && b.gender !== patient.gender) continue;
    const per = DAYS[b.ageUnit] ?? DAYS.years;
    if (b.ageFrom != null || b.ageTo != null) {
      if (days == null) continue;
      // "From" is inclusive, "to" is not (half a day of slack for rounding).
      if (b.ageFrom != null && days < b.ageFrom * per - 0.5) continue;
      if (b.ageTo != null && days >= b.ageTo * per - 0.5) continue;
    }
    return b;
  }
  return null;
}

/** The range that applies to this patient: age band → child → gender → all. */
export function rangeFor(param: Pick<LabParameter, 'ranges'> & { bands?: AgeBand[] }, patient: { gender?: string | null; age?: number | null; ageUnit?: string | null }): Range | null {
  const band = bandFor(param.bands, patient);
  if (band) return { low: band.low ?? null, high: band.high ?? null };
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
  if (!v || param.input === 'heading') return '';
  if (param.input === 'text') {
    if (param.normalText && v.toLowerCase() !== param.normalText.toLowerCase()) return 'A';
    return '';
  }
  const n = Number(v.replace(/,/g, '').replace(/^[<>]=?\s*/, ''));
  if (!Number.isFinite(n) || !range) return '';
  if (range.low != null && n < range.low) return 'L';
  if (range.high != null && n > range.high) return 'H';
  return '';
}

/** Phase 9: value beyond the panic limits (numbers only). */
export function isCritical(param: Pick<LabParameter, 'input' | 'critical'>, value: string | null | undefined): boolean {
  if (param.input !== 'number' || !param.critical) return false;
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
