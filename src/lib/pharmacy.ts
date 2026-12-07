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

/* ── Stock-out reasons, supplier terms, CSV (pure, shared by server and screens) ── */

/** Why stock leaves other than a sale. `kind` is the StockMove kind it is saved as. */
export const STOCK_OUT_REASONS = [
  { value: 'damage', kind: 'damage', label: 'Damaged / broken' },
  { value: 'expired', kind: 'expired', label: 'Expired' },
  { value: 'theft', kind: 'loss', label: 'Theft' },
  { value: 'lost', kind: 'loss', label: 'Lost / missing' },
  { value: 'store_use', kind: 'internal', label: 'Hospital / store use' },
  { value: 'free_sample', kind: 'internal', label: 'Free sample' },
  { value: 'donation', kind: 'internal', label: 'Donation' },
  { value: 'supplier_return', kind: 'supplier_return', label: 'Return to supplier' },
  { value: 'recall', kind: 'supplier_return', label: 'Product recall (back to supplier)' },
] as const;
export type StockOutReason = (typeof STOCK_OUT_REASONS)[number]['value'];

/** Common pharmacy categories, offered in the medicine form (free text still allowed). */
export const PHARMACY_CATEGORIES = [
  'Tablets & Capsules',
  'Syrups & Suspensions',
  'Injections & Infusions',
  'Drops (eye / ear / nose)',
  'Creams & Ointments',
  'Inhalers',
  'Surgical & Disposables',
  'Medical Devices',
  'Baby Care & Milk',
  'Vitamins & Supplements',
];

/**
 * How much of a supplier's balance is past its credit days.
 * Bills are paid oldest-first, so whatever is still owed beyond the bills made
 * inside the credit window is overdue. `recentTotals` = bill totals dated within the window.
 */
export function overdueAmount(balance: number, creditDays: number | undefined, recentTotals: number[]): number {
  if (!creditDays || balance <= 0) return 0;
  const recent = recentTotals.reduce((s, x) => s + x, 0);
  return Math.max(0, Math.round(balance - recent));
}

/** YYYY-MM-DD plus n days (calendar, no time zone surprises). */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Small CSV reader: quoted fields, "" escapes, commas/newlines inside quotes, CRLF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const s = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some((x) => x.trim() !== '')) rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== '')) rows.push(row);
  return rows;
}

export function toCsv(rows: (string | number | null | undefined)[][]): string {
  const esc = (v: string | number | null | undefined) => {
    const t = v == null ? '' : String(v);
    return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  return rows.map((r) => r.map(esc).join(',')).join('\r\n');
}

/** Medicine list columns, used by both export and import. */
export const MEDICINE_CSV_COLUMNS = [
  'name',
  'genericName',
  'company',
  'category',
  'form',
  'barcode',
  'unit',
  'packName',
  'unitsPerPack',
  'salePrice',
  'packSalePrice',
  'lowStockThreshold',
  'rackLocation',
  'prescriptionRequired',
  'urduName',
] as const;

/** CSV text → objects keyed by MEDICINE_CSV_COLUMNS (header names matched loosely). */
export function medicinesFromCsv(text: string): Record<string, string>[] {
  const [head, ...body] = parseCsv(text);
  if (!head) return [];
  const norm = (h: string) => h.toLowerCase().replace(/[^a-z]/g, '');
  const alias: Record<string, string> = { generic: 'genericName', salt: 'genericName', price: 'salePrice', saleprice: 'salePrice', rack: 'rackLocation', packsize: 'unitsPerPack', unitsperpack: 'unitsPerPack', pack: 'packName', rx: 'prescriptionRequired', lowstock: 'lowStockThreshold', reorderlevel: 'lowStockThreshold' };
  const idx = head.map((h) => {
    const n = norm(h);
    return MEDICINE_CSV_COLUMNS.find((c) => c.toLowerCase() === n) ?? alias[n] ?? null;
  });
  return body.map((r) => {
    const o: Record<string, string> = {};
    idx.forEach((k, i) => {
      if (k && r[i] != null && r[i].trim() !== '') o[k] = r[i].trim();
    });
    return o;
  });
}
