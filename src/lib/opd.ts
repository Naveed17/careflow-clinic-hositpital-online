/**
 * OPD rules shared by server and screens. Business rules from handover 6.2.
 * Pure functions only: no DB, no React.
 */
import { rs } from './money';

export const TOKEN_TYPES = ['regular', 'priority', 'appointment', 'emergency', 'test_only', 'xray'] as const;
export type TokenType = (typeof TOKEN_TYPES)[number];
export const TOKEN_TYPE_LABEL: Record<TokenType, string> = {
  regular: 'Regular',
  priority: 'Priority',
  appointment: 'Appointment',
  emergency: 'Emergency',
  test_only: 'Test Only',
  xray: 'X-Ray',
};
/** Token types with no consultation: tests only (X-Ray tokens take X-Ray tests only, on their own number series). */
export const isTestToken = (t: TokenType) => t === 'test_only' || t === 'xray';

/** Handover statuses + CareFlow's Skipped. */
export const TOKEN_STATUSES = ['waiting', 'called', 'with_doctor', 'done', 'skipped', 'cancelled'] as const;
export type TokenStatus = (typeof TOKEN_STATUSES)[number];
export const TOKEN_STATUS_LABEL: Record<TokenStatus, string> = {
  waiting: 'Waiting',
  called: 'Called',
  with_doctor: 'With Doctor',
  done: 'Done',
  skipped: 'Skipped',
  cancelled: 'Cancelled',
};
export const ACTIVE_STATUSES: TokenStatus[] = ['waiting', 'called', 'with_doctor'];

/** Allowed status moves. Cancel has its own route (needs a reason and refunds). */
export const STATUS_FLOW: Record<TokenStatus, TokenStatus[]> = {
  waiting: ['called', 'with_doctor', 'done', 'skipped'],
  called: ['waiting', 'with_doctor', 'done', 'skipped'],
  with_doctor: ['done', 'waiting'],
  skipped: ['waiting'],
  done: ['waiting'],
  cancelled: [],
};

export const FEE_TYPES = ['full', 'half', 'free', 'custom'] as const;
export type FeeType = (typeof FEE_TYPES)[number];
export const FEE_TYPE_LABEL: Record<FeeType, string> = { full: 'Full', half: 'Half', free: 'Free', custom: 'Custom' };

/** Consultation price for a fee type. Custom uses the typed amount. */
export function consultationPrice(feeType: FeeType, doctorFee: number, customAmount?: number): number {
  switch (feeType) {
    case 'full':
      return rs(doctorFee);
    case 'half':
      return rs(doctorFee / 2);
    case 'free':
      return 0;
    case 'custom':
      return Math.max(0, rs(customAmount ?? 0));
  }
}

/** 'panel' = corporate / insurance from the payer master (phase 5). */
export const PAYER_TYPES = ['cash', 'govt_card', 'panel'] as const;
export type PayerType = (typeof PAYER_TYPES)[number];

/** 'procedure' = Minor OT / Derm / Cath / dialysis billed on the token (phase 8). */
export const CHARGE_KINDS = ['consultation', 'service', 'pharmacy', 'procedure'] as const;
export type ChargeKind = (typeof CHARGE_KINDS)[number];

export const LINE_STATUSES = ['pending', 'processing', 'ready'] as const;
export type LineStatus = (typeof LINE_STATUSES)[number];

/** Minimal shapes so both Mongoose docs and JSON from the API fit. */
export interface LineLike {
  price: number;
  discount: number;
  payerShare: 'patient' | 'scheme';
  /** Phase 5: on a panel line, the part the patient pays (co-pay, Rs). */
  coPay?: number;
  refunds: { amount: number; method?: string }[];
}
export interface TokenLike {
  status: string;
  charges: LineLike[];
  payments: { amount: number; method: string }[];
}

export function lineNet(line: LineLike): number {
  return Math.max(0, rs(line.price) - rs(line.discount));
}
export function lineRefunded(line: LineLike): number {
  return line.refunds.reduce((s, r) => s + rs(r.amount), 0);
}
/** What can still be refunded on this line. */
export function lineRefundable(line: LineLike): number {
  return Math.max(0, lineNet(line) - lineRefunded(line));
}

export interface TokenTotals {
  /** Sum of all lines after discount, before refunds. */
  billed: number;
  discount: number;
  refunded: number;
  /** Patient's share after refunds. */
  patientNet: number;
  /** Owed by the govt card scheme (patient pays 0 on these lines). */
  schemeDue: number;
  /** Money received from the patient (cash + digital), minus refunds given back. Credit (khata) is not money received. */
  paidNet: number;
  /** Put on the patient's khata at token time. */
  onCredit: number;
  /** Still to collect from the patient (and not on khata). */
  due: number;
}

/**
 * Token bill. Rules:
 *  - each line: net = price − discount; refunds come off the net.
 *  - scheme lines: patient pays 0, whole net owed by the scheme.
 *  - payments with method "credit" go to the patient's khata, not cash.
 *  - refunds are money given back, so they reduce paidNet too (balance stays right).
 */
export function tokenTotals(token: TokenLike): TokenTotals {
  let billed = 0;
  let discount = 0;
  let refunded = 0;
  let patientNet = 0;
  let schemeDue = 0;
  for (const line of token.charges) {
    const net = lineNet(line);
    const ref = lineRefunded(line);
    billed += net;
    discount += rs(line.discount);
    refunded += ref;
    if (line.payerShare === 'scheme') {
      // Split payer: the patient pays the co-pay, the panel the rest.
      const own = Math.min(rs(line.coPay ?? 0), net - ref);
      patientNet += own;
      schemeDue += net - ref - own;
    } else patientNet += net - ref;
  }
  const received = token.payments.filter((p) => p.method !== 'credit').reduce((s, p) => s + rs(p.amount), 0);
  // Credit rows can be negative: refunds/cancels taken off the khata.
  const onCredit = token.payments.filter((p) => p.method === 'credit').reduce((s, p) => s + rs(p.amount), 0);
  // Only money actually handed back reduces what was received. "credit" refunds come off the khata
  // (or waive an unpaid amount) and never touch cash.
  const cashRefunds = token.charges
    .filter((l) => l.payerShare === 'patient')
    .flatMap((l) => l.refunds)
    .filter((r) => r.method !== 'credit')
    .reduce((s, r) => s + rs(r.amount), 0);
  const paidNet = received - cashRefunds;
  const due = Math.max(0, patientNet - paidNet - onCredit);
  return { billed, discount, refunded, patientNet, schemeDue, paidNet, onCredit, due };
}

/**
 * Govt card region guessed from the first CNIC digit. Only a guess: the counter
 * can change it (handover 6.2). Check the AJK/GB codes with a real card list.
 */
export function regionFromCnic(cnic: string | undefined | null): string | null {
  const first = (cnic ?? '').replace(/\D/g, '')[0];
  switch (first) {
    case '1':
      return 'kpk';
    case '2':
      return 'kpk'; // old FATA codes, now part of KPK
    case '3':
      return 'punjab';
    case '4':
      return 'sindh';
    case '5':
      return 'balochistan';
    case '6':
      return 'islamabad';
    case '7':
      return 'gb';
    case '8':
      return 'ajk';
    default:
      return null;
  }
}

export const REGION_LABEL: Record<string, string> = {
  punjab: 'Punjab',
  kpk: 'Khyber Pakhtunkhwa',
  sindh: 'Sindh',
  balochistan: 'Balochistan',
  islamabad: 'Islamabad',
  gb: 'Gilgit-Baltistan',
  ajk: 'Azad Kashmir',
};

export function padToken(n: number): string {
  return String(n).padStart(3, '0');
}

/** "Ali S/O Ahmed" */
export function patientDisplayName(p: { name: string; guardianRelation?: string | null; guardianName?: string | null }): string {
  return p.guardianRelation && p.guardianName ? `${p.name} ${p.guardianRelation} ${p.guardianName}` : p.name;
}

export function ageLabel(p: { age?: number | null; ageUnit?: string | null }): string {
  if (p.age == null) return '';
  const unit = p.ageUnit === 'months' ? 'M' : p.ageUnit === 'days' ? 'D' : 'Y';
  return `${p.age}${unit}`;
}

/** Test names that are X-Rays even if saved under another type (to avoid adding them twice). */
export const looksLikeXray = (name: string) => /x[\s.-]*ray|radiograph/i.test(name);
