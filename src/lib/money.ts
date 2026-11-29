/**
 * Money is stored as whole rupees (Number, integer), same meaning as LocalPro,
 * so migrated amounts need no conversion. Always round through `rs()`.
 */
export function rs(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n);
}

const fmt = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 0 });

/** `Rs. 1,234` (handover 1: currency print format). */
export function formatRs(value: unknown): string {
  const n = rs(value);
  return `${n < 0 ? '-' : ''}Rs. ${fmt.format(Math.abs(n))}`;
}

export const PAYMENT_METHODS = ['cash', 'easypaisa', 'jazzcash', 'credit', 'bank', 'cheque'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  cash: 'Cash',
  easypaisa: 'Easypaisa',
  jazzcash: 'JazzCash',
  credit: 'Credit (Khata)',
  bank: 'Bank',
  cheque: 'Cheque',
};
