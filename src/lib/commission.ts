import { rs } from './money';

/**
 * Doctor commission rules (handover 6.11, parity rule 9). Pure maths, shared by
 * the server and tests.
 */
export const COMMISSION_CATEGORIES = ['opd', 'ipd_visit', 'diagnostics', 'ot', 'referral'] as const;
export type CommissionCategory = (typeof COMMISSION_CATEGORIES)[number];
export const COMMISSION_CATEGORY_LABEL: Record<CommissionCategory, string> = {
  opd: 'OPD consultation',
  ipd_visit: 'IPD visit',
  diagnostics: 'Diagnostics (tests)',
  ot: 'OT surgeon',
  referral: 'Referred tests (lab / X-Ray)',
};

export interface CommissionRule {
  type: 'percent' | 'fixed';
  value: number;
}
export type CommissionRules = Partial<Record<CommissionCategory, CommissionRule>>;
export type DiscountMode = 'hospital_first' | 'proportional';

/** Share on the full (undiscounted) price. Fixed is never above the price. */
export function grossShare(rule: CommissionRule | undefined, price: number): number {
  if (!rule || !(rule.value > 0) || !(price > 0)) return 0;
  const raw = rule.type === 'percent' ? (price * Math.min(100, rule.value)) / 100 : rule.value;
  return rs(Math.min(raw, price));
}

/**
 * Doctor's share of one charge line.
 * - `hospital_first`: discounts and refunds come out of the hospital's part
 *   first; the doctor keeps the gross share while the line still covers it.
 * - `proportional`: the share shrinks in step with what the line really earns.
 * Never more than what the line earns (price − discount − refunds).
 */
export function lineShare(rule: CommissionRule | undefined, line: { price: number; discount?: number; refunded?: number }, mode: DiscountMode): number {
  const price = rs(line.price);
  const earns = Math.max(0, price - rs(line.discount ?? 0) - rs(line.refunded ?? 0));
  const gross = grossShare(rule, price);
  if (gross === 0 || earns === 0) return 0;
  if (mode === 'proportional') return Math.min(earns, rs((gross * earns) / price));
  return Math.min(gross, earns);
}

/** Which rule a charge line falls under, or null when it earns nobody a share. */
export function categoryOf(kind: string): CommissionCategory | null {
  if (kind === 'consultation') return 'opd';
  if (kind === 'doctor_visit') return 'ipd_visit';
  if (kind === 'service') return 'diagnostics';
  if (kind === 'procedure') return 'ot';
  return null;
}

/** `DP-0001`. */
export function payoutNo(n: number): string {
  return `DP-${String(n).padStart(4, '0')}`;
}
