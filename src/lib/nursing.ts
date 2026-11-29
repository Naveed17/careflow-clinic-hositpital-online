/**
 * Nursing station rules (handover phase 7): medication schedule (MAR),
 * intake / output balance. Pure, shared by server, screens and tests.
 */
export const FREQUENCIES = ['OD', 'BD', 'TDS', 'QID', 'HS', 'Q6H', 'Q8H', 'Q12H', 'STAT', 'SOS'] as const;
export type Frequency = (typeof FREQUENCIES)[number];
export const FREQUENCY_LABEL: Record<Frequency, string> = {
  OD: 'Once a day',
  BD: 'Twice a day',
  TDS: 'Three times a day',
  QID: 'Four times a day',
  HS: 'At bedtime',
  Q6H: 'Every 6 hours',
  Q8H: 'Every 8 hours',
  Q12H: 'Every 12 hours',
  STAT: 'Once, now',
  SOS: 'When needed',
};
/** Ward round times (PKT hour of day) for each frequency. STAT / SOS have no fixed slots. */
export const SLOT_HOURS: Record<Frequency, number[]> = {
  OD: [9],
  BD: [9, 21],
  TDS: [8, 14, 20],
  QID: [6, 12, 18, 22],
  HS: [22],
  Q6H: [0, 6, 12, 18],
  Q8H: [6, 14, 22],
  Q12H: [8, 20],
  STAT: [],
  SOS: [],
};
export const ROUTES = ['Oral', 'IV', 'IM', 'SC', 'Inhaled', 'Topical', 'PR', 'SL', 'Nebulised', 'Drops'] as const;
export const GIVE_STATUSES = ['given', 'held', 'refused', 'missed'] as const;
export type GiveStatus = (typeof GIVE_STATUSES)[number];

export const INTAKE_ROUTES = ['Oral', 'IV fluid', 'NG / RT feed', 'Blood'] as const;
export const OUTPUT_ROUTES = ['Urine', 'Drain', 'Vomit', 'Stool', 'NG aspirate'] as const;

const PKT_MS = 5 * 3600000;
/** UTC instant of a PKT date + hour. */
export function pktAt(date: string, hour: number): Date {
  return new Date(Date.parse(`${date}T00:00:00Z`) + hour * 3600000 - PKT_MS);
}

export interface MedOrderLike {
  frequency: Frequency;
  startAt: Date | string;
  stopAt?: Date | string | null;
  administrations: { at: Date | string; slotAt?: Date | string | null; status: GiveStatus }[];
}

export interface Slot {
  at: Date;
  state: 'done' | 'held' | 'due' | 'overdue' | 'upcoming';
  status?: GiveStatus;
}

/**
 * The scheduled doses of one order on one PKT day, each matched to what the
 * nurse recorded. A dose is "due" from 1 hour before to 1 hour after its time,
 * then "overdue" until something is recorded for it.
 */
export function slotsForDay(order: MedOrderLike, date: string, now = new Date()): Slot[] {
  const start = new Date(order.startAt);
  const stop = order.stopAt ? new Date(order.stopAt) : null;
  const out: Slot[] = [];
  for (const h of SLOT_HOURS[order.frequency]) {
    const at = pktAt(date, h);
    // First dose: the slot must not be earlier than 1 h before the order started.
    if (at.getTime() < start.getTime() - 3600000) continue;
    if (stop && at > stop) continue;
    const rec = order.administrations.find((a) => a.slotAt && new Date(a.slotAt).getTime() === at.getTime());
    if (rec) {
      out.push({ at, state: rec.status === 'given' ? 'done' : 'held', status: rec.status });
      continue;
    }
    const diff = now.getTime() - at.getTime();
    out.push({ at, state: diff > 3600000 ? 'overdue' : diff >= -3600000 ? 'due' : 'upcoming' });
  }
  return out;
}

/** Intake − output for a list of entries (ml). */
export function ioBalance(entries: { direction: 'intake' | 'output'; amountMl: number }[]): { intake: number; output: number; balance: number } {
  const intake = entries.filter((e) => e.direction === 'intake').reduce((s, e) => s + e.amountMl, 0);
  const output = entries.filter((e) => e.direction === 'output').reduce((s, e) => s + e.amountMl, 0);
  return { intake, output, balance: intake - output };
}
