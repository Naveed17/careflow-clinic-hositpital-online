/**
 * IPD census maths (handover phase 10): occupied bed-days, occupancy %,
 * average length of stay. Pure, shared by server and tests.
 */
export interface StayLike {
  wardId: string;
  from: Date | string;
  to?: Date | string | null;
}

const DAY = 86400000;

/** Bed-days each ward was occupied inside [start, end] (open stays run to `now`). */
export function occupiedBedDays(stays: StayLike[], start: Date, end: Date, now = new Date()): Map<string, number> {
  const out = new Map<string, number>();
  const stop = Math.min(+end, +now);
  for (const s of stays) {
    const a = Math.max(+new Date(s.from), +start);
    const b = Math.min(s.to ? +new Date(s.to) : +now, stop);
    if (b <= a) continue;
    out.set(s.wardId, (out.get(s.wardId) ?? 0) + (b - a) / DAY);
  }
  return out;
}

/** Occupancy % = occupied bed-days ÷ (beds × days in the period, up to now). */
export function occupancyPct(bedDays: number, beds: number, start: Date, end: Date, now = new Date()): number {
  const days = Math.max(0, (Math.min(+end, +now) - +start) / DAY);
  if (beds <= 0 || days <= 0) return 0;
  return Math.round((bedDays / (beds * days)) * 1000) / 10;
}

/** Average length of stay (days, 1 decimal) of discharged patients. */
export function alos(stays: { admittedAt: Date | string; dischargedAt: Date | string }[]): number | null {
  if (stays.length === 0) return null;
  const total = stays.reduce((s, x) => s + Math.max(0, +new Date(x.dischargedAt) - +new Date(x.admittedAt)), 0);
  return Math.round((total / stays.length / DAY) * 10) / 10;
}
