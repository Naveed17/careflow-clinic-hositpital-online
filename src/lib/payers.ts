import { rs } from './money';

/** Panel / insurance billing and claim rules (handover phase 5). Pure, shared by server and tests. */
export const PAYER_KIND_LABEL: Record<string, string> = { govt_card: 'Govt card', panel: 'Corporate panel', insurance: 'Insurance' };
export const CLAIM_STATUS_LABEL: Record<string, string> = {
  pending: 'Pending',
  submitted: 'Submitted',
  approved: 'Approved',
  partly_approved: 'Partly approved',
  rejected: 'Rejected',
  paid: 'Paid',
};

/** Price for a panel patient: rate-card price, else the normal price less the panel's discount. */
export function panelPrice(basePrice: number, serviceId: string | undefined, payer: { rateCard?: { serviceId: unknown; price: number }[]; discountPercent?: number }): number {
  const rate = serviceId ? payer.rateCard?.find((r) => String(r.serviceId) === serviceId) : undefined;
  if (rate) return rs(rate.price);
  return rs(basePrice * (1 - Math.min(100, Math.max(0, payer.discountPercent ?? 0)) / 100));
}

/** Patient's co-pay on a net amount. */
export function coPayOf(net: number, percent: number): number {
  return rs((net * Math.min(100, Math.max(0, percent))) / 100);
}

/** Aging bucket by days since the service. */
export function agingBucket(days: number): '0-30' | '31-60' | '61-90' | '90+' {
  return days <= 30 ? '0-30' : days <= 60 ? '31-60' : days <= 90 ? '61-90' : '90+';
}

/** What is still to come from the payer on a claim. */
export function claimOutstanding(c: { status: string; amount: number; approvedAmount?: number | null; paidAmount?: number | null }): number {
  if (c.status === 'rejected') return 0;
  const due = c.status === 'approved' || c.status === 'partly_approved' || c.status === 'paid' ? (c.approvedAmount ?? c.amount) : c.amount;
  return Math.max(0, rs(due) - rs(c.paidAmount ?? 0));
}

/** `CLM-0001`. */
export function claimNo(n: number): string {
  return `CLM-${String(n).padStart(4, '0')}`;
}
