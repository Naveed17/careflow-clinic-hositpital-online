/**
 * Pharmacy rules shared by server and screens (handover 6.5, rule 8).
 * Pure functions only.
 */
import { rs } from './money';

export interface BatchLike {
  _id: unknown;
  branchId: unknown;
  batchNumber: string;
  expiry: string; // YYYY-MM-DD
  quantity: number;
  purchasePrice: number;
}

export interface Pick {
  batchId: unknown;
  batchNumber: string;
  expiry: string;
  quantity: number;
  unitCost: number;
}

const sameId = (a: unknown, b: unknown) => String(a) === String(b);

/** Sellable stock of one branch: not expired (expiry on/after today). */
export function sellableBatches<T extends BatchLike>(batches: T[], branchId: unknown, today: string): T[] {
  return batches
    .filter((b) => sameId(b.branchId, branchId) && b.quantity > 0 && b.expiry >= today)
    .sort((a, b) => (a.expiry === b.expiry ? 0 : a.expiry < b.expiry ? -1 : 1));
}

export function stockOf(batches: BatchLike[], branchId: unknown, today?: string): number {
  return batches.filter((b) => sameId(b.branchId, branchId) && (!today || b.expiry >= today)).reduce((s, b) => s + b.quantity, 0);
}

/**
 * FIFO by earliest expiry (rule 8). Returns the batches to take from, or null
 * if there is not enough unexpired stock.
 */
export function pickFifo(batches: BatchLike[], branchId: unknown, quantity: number, today: string): Pick[] | null {
  let left = quantity;
  const picks: Pick[] = [];
  for (const b of sellableBatches(batches, branchId, today)) {
    if (left <= 0) break;
    const take = Math.min(left, b.quantity);
    picks.push({ batchId: b._id, batchNumber: b.batchNumber, expiry: b.expiry, quantity: take, unitCost: b.purchasePrice });
    left -= take;
  }
  return left > 0 ? null : picks;
}

/** Price of one line: units × price, less line discount %. */
export function lineTotal(qty: number, unitPrice: number, discountPct: number): number {
  return Math.max(0, rs(qty * unitPrice * (1 - Math.min(100, Math.max(0, discountPct)) / 100)));
}

/** "MM/YY" or "MM/YYYY" on the box → last day of that month. Full dates pass through. */
export function normalizeExpiry(v: string): string | null {
  const s = v.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const mm = s.match(/^(\d{1,2})[/-](\d{2}|\d{4})$/); // 03/27 or 03/2027
  const ym = s.match(/^(\d{4})-(\d{1,2})$/); // 2027-03 (month input)
  let year: number;
  let month: number;
  if (mm) {
    month = Number(mm[1]);
    year = Number(mm[2].length === 2 ? `20${mm[2]}` : mm[2]);
  } else if (ym) {
    year = Number(ym[1]);
    month = Number(ym[2]);
  } else return null;
  if (month < 1 || month > 12) return null;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, '0')}-${String(last).padStart(2, '0')}`;
}

export function invoiceNo(n: number): string {
  return `I-${String(n).padStart(4, '0')}`;
}
export function returnNo(year: number, n: number): string {
  return `RTN-${year}-${String(n).padStart(4, '0')}`;
}
