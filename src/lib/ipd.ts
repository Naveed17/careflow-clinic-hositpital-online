/**
 * IPD / ER rules (handover 6.7, rules 3–6). Pure functions, shared by server
 * and screens. These numbers are what live hospitals already use: change only
 * with the owner's agreement.
 */
import { rs } from './money';
import { pkDate } from './tz';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

export type RoomRule = 'per24h' | 'calendar';

export interface StayLike {
  wardName?: string;
  bedName?: string;
  rateType: 'daily' | 'hourly';
  rate: number;
  from: Date | string;
  /** Missing = still in this bed. */
  to?: Date | string | null;
}

export interface RoomLine {
  label: string;
  units: number;
  unitName: 'day' | 'hour';
  rate: number;
  amount: number;
}

/** Every Pakistan calendar date from `a` to `b`, inclusive. */
function pkDatesBetween(a: Date, b: Date): string[] {
  const out: string[] = [];
  let d = pkDate(a);
  const last = pkDate(b);
  while (d <= last) {
    out.push(d);
    const next = new Date(`${d}T12:00:00+05:00`);
    next.setUTCDate(next.getUTCDate() + 1);
    d = pkDate(next);
  }
  return out;
}

/**
 * Room charge for all bed stays (rule 3 and 4: each stay billed at its own ward rate).
 *  - hourly ward: each started hour, minimum 1.
 *  - daily ward, per24h: each started 24 hours = a day, minimum 1.
 *  - daily ward, calendar: each date counts once; on a transfer day the date
 *    goes to the NEW bed.
 */
export function roomCharges(stays: StayLike[], rule: RoomRule, now: Date = new Date()): RoomLine[] {
  const lines: RoomLine[] = [];
  const sorted = [...stays].sort((a, b) => +new Date(a.from) - +new Date(b.from));

  // Calendar rule: give each date to the last daily stay that touches it.
  const calendarDays = new Map<number, number>();
  if (rule === 'calendar') {
    const owner = new Map<string, number>();
    sorted.forEach((s, i) => {
      if (s.rateType !== 'daily') return;
      const from = new Date(s.from);
      const to = s.to ? new Date(s.to) : now;
      for (const d of pkDatesBetween(from, to)) owner.set(d, i); // later stays overwrite → new bed wins
    });
    for (const i of owner.values()) calendarDays.set(i, (calendarDays.get(i) ?? 0) + 1);
  }

  sorted.forEach((s, i) => {
    const from = new Date(s.from);
    const to = s.to ? new Date(s.to) : now;
    const ms = Math.max(0, +to - +from);
    const label = [s.wardName, s.bedName].filter(Boolean).join(' · ') || 'Room';
    if (s.rateType === 'hourly') {
      const hours = Math.max(1, Math.ceil(ms / HOUR));
      lines.push({ label, units: hours, unitName: 'hour', rate: rs(s.rate), amount: hours * rs(s.rate) });
      return;
    }
    const days = rule === 'calendar' ? (calendarDays.get(i) ?? 0) : Math.max(1, Math.ceil(ms / DAY));
    if (days > 0) lines.push({ label, units: days, unitName: 'day', rate: rs(s.rate), amount: days * rs(s.rate) });
  });
  return lines;
}

export interface IpdChargeLike {
  kind: string;
  price: number;
  discount: number;
  /** Phase 5: covered by the admission's package (not billed on its own). */
  packageId?: unknown;
  refunds: { amount: number }[];
}
export interface IpdPaymentLike {
  kind: 'advance' | 'deposit' | 'final' | 'returned';
  amount: number;
  method: string;
}

export interface AdmissionBill {
  /** Package price (0 when none). */
  package: number;
  /** Room charges the package already covers. */
  roomIncluded: number;
  /** What the patient pays (all for cash, co-pay for a panel, 0 for govt card). */
  patientShare: number;
  room: number;
  visits: number;
  services: number;
  medicines: number;
  procedures: number;
  other: number;
  gross: number;
  billDiscount: number;
  net: number;
  paid: number;
  balance: number; // negative = refund due
  /** Govt card: whole net is owed by the scheme, patient pays 0. */
  schemeDue: number;
  patientDue: number;
}

const lineNet = (l: IpdChargeLike) => Math.max(0, rs(l.price) - rs(l.discount) - l.refunds.reduce((s, r) => s + rs(r.amount), 0));

/**
 * Handover 6.7 bill formula:
 *   Gross    = Room + Doctor visits + Tests/Services + Medicines + OT
 *   Net bill = Gross − Bill discount
 *   Paid     = Advance + Deposits − Money returned + Final payment
 *   Balance  = Net bill − Paid      (negative = "Refund Due")
 *   Govt card: patient pays 0; whole net bill is owed by the scheme.
 * Khata ("credit") payments count as paid here; they move the debt to the patient's khata.
 */
export function admissionBill(
  input: {
    charges: IpdChargeLike[];
    payments: IpdPaymentLike[];
    discount: number;
    payerType: 'cash' | 'govt_card' | 'panel';
    /** Panel: patient's share of the bill in % (phase 5). */
    coPayPercent?: number;
    /** Fixed-price package: its price replaces the covered lines and the first `roomDays` room days. */
    package?: { name: string; price: number; roomDays: number } | null;
  },
  room: RoomLine[],
): AdmissionBill {
  const billable = input.charges.filter((c) => !(input.package && c.packageId));
  const sum = (kinds: string[]) => billable.filter((c) => kinds.includes(c.kind)).reduce((s, c) => s + lineNet(c), 0);
  const roomFull = room.reduce((s, r) => s + r.amount, 0);
  const roomIncluded = input.package ? packageRoomValue(room, input.package.roomDays) : 0;
  const roomTotal = roomFull - roomIncluded;
  const pkg = input.package ? rs(input.package.price) : 0;
  const visits = sum(['doctor_visit']);
  const services = sum(['service', 'er_fee']);
  const medicines = sum(['pharmacy']);
  const procedures = sum(['procedure']);
  const other = sum(['other']);
  const gross = pkg + roomTotal + visits + services + medicines + procedures + other;
  const billDiscount = Math.min(rs(input.discount), gross);
  const net = gross - billDiscount;
  const paid = input.payments.reduce((s, p) => s + (p.kind === 'returned' ? -rs(p.amount) : rs(p.amount)), 0);
  const isGovt = input.payerType === 'govt_card';
  const isPanel = input.payerType === 'panel';
  // Who owes what: govt card = scheme pays all; panel = patient pays the co-pay %; cash = patient pays all.
  const patientShare = isGovt ? 0 : isPanel ? rs((net * Math.min(100, Math.max(0, input.coPayPercent ?? 0))) / 100) : net;
  const schemeDue = net - patientShare;
  const balance = patientShare - paid || 0; // "|| 0" avoids -0
  return {
    package: pkg,
    roomIncluded,
    patientShare,
    room: roomTotal,
    visits,
    services,
    medicines,
    procedures,
    other,
    gross,
    billDiscount,
    net,
    paid,
    balance,
    schemeDue,
    patientDue: Math.max(0, balance),
  };
}

export const DISCHARGE_TYPES = ['normal', 'dor', 'lama', 'referred', 'expired'] as const;
export type DischargeType = (typeof DISCHARGE_TYPES)[number];
export const DISCHARGE_TYPE_LABEL: Record<DischargeType, string> = {
  normal: 'Normal',
  dor: 'DOR (on request)',
  lama: 'LAMA',
  referred: 'Referred',
  expired: 'Expired',
};
export const DISCHARGE_CONDITIONS = ['satisfactory', 'stable', 'guarded', 'critical', 'expired'] as const;

export const TRIAGE = ['red', 'yellow', 'green'] as const;
export type Triage = (typeof TRIAGE)[number];

export const BED_STATUSES = ['available', 'occupied', 'reserved', 'cleaning', 'maintenance'] as const;
export type BedStatus = (typeof BED_STATUSES)[number];

export function admissionNo(n?: number | null): string {
  return n ? `ADM-${String(n).padStart(4, '0')}` : '';
}
export function erNo(n?: number | null): string {
  return n ? `ER-${String(n).padStart(4, '0')}` : '';
}

/** Value of the first `days` room days (daily wards; hourly bays count 24 h as a day), cheapest-first is not assumed: in order of stay. */
export function packageRoomValue(room: RoomLine[], days: number): number {
  let left = Math.max(0, days);
  let value = 0;
  for (const r of room) {
    if (left <= 0) break;
    const perDay = r.unitName === 'hour' ? r.rate * 24 : r.rate;
    const unitsAsDays = r.unitName === 'hour' ? r.units / 24 : r.units;
    const take = Math.min(left, unitsAsDays);
    value += Math.min(r.amount, Math.round(take * perDay));
    left -= take;
  }
  return value;
}
