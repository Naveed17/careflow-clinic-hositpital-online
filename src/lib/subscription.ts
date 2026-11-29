import { rs } from './money';

/** Super-admin billing (handover 6.19, parity rule 13). Pure maths. */
export const BILLING_DURATIONS = ['monthly', 'six_months', 'annual'] as const;
export type BillingDuration = (typeof BILLING_DURATIONS)[number];
export const DURATION_LABEL: Record<BillingDuration, string> = { monthly: 'Monthly', six_months: '6 months', annual: 'Annual' };
/** 6 months are charged as 5, a year as 10. */
export const DURATION_MULTIPLIER: Record<BillingDuration, number> = { monthly: 1, six_months: 5, annual: 10 };
export const DURATION_MONTHS: Record<BillingDuration, number> = { monthly: 1, six_months: 6, annual: 12 };

export interface AddOn {
  label: string;
  monthly: number;
}

export interface PlanPricing {
  /** Standard monthly price of the plan. */
  standardAmount: number;
  addOns?: AddOn[];
  monthlyDiscount?: number;
  /** When set (> 0) this is the whole period's price: it wins over everything. */
  customAmount?: number;
  billingDuration: BillingDuration;
}

export interface InvoiceLine {
  label: string;
  amount: number;
}

/**
 * Invoice lines for one billing period. Add-ons are added to the monthly
 * price before the multiplier; the discount is monthly too.
 */
export function periodLines(p: PlanPricing): { lines: InvoiceLine[]; total: number } {
  const mult = DURATION_MULTIPLIER[p.billingDuration];
  const months = DURATION_MONTHS[p.billingDuration];
  if (p.customAmount && p.customAmount > 0) {
    return { lines: [{ label: `Subscription, ${months} month(s) (agreed price)`, amount: rs(p.customAmount) }], total: rs(p.customAmount) };
  }
  const per = mult === months ? '' : ` (charged as ${mult})`;
  const lines: InvoiceLine[] = [{ label: `Plan ${rs(p.standardAmount)} × ${months} month(s)${per}`, amount: rs(p.standardAmount) * mult }];
  for (const a of p.addOns ?? []) if (a.monthly > 0) lines.push({ label: `Add-on: ${a.label} ${rs(a.monthly)} × ${mult}`, amount: rs(a.monthly) * mult });
  const gross = lines.reduce((s, l) => s + l.amount, 0);
  const discount = Math.min(gross, rs(p.monthlyDiscount ?? 0) * mult);
  if (discount > 0) lines.push({ label: `Discount ${rs(p.monthlyDiscount ?? 0)} × ${mult}`, amount: -discount });
  return { lines, total: gross - discount };
}

/** End date after renewing: from the later of today and the current end date. */
export function renewedEnd(currentEnd: Date | null | undefined, duration: BillingDuration, now = new Date()): { from: Date; to: Date } {
  const from = currentEnd && currentEnd > now ? new Date(currentEnd) : new Date(now);
  const to = new Date(from);
  to.setUTCMonth(to.getUTCMonth() + DURATION_MONTHS[duration]);
  return { from, to };
}

/** `CF-INV-0001`. */
export function subscriptionInvoiceNo(n: number): string {
  return `CF-INV-${String(n).padStart(4, '0')}`;
}
