/**
 * Pakistan time helpers. Everything date-based (token reset, shifts, reports)
 * uses Asia/Karachi, never the server's or browser's zone and never UTC.
 * (CareFlow bug: `new Date().toISOString().slice(0, 10)` gave yesterday's date
 * between 00:00 and 05:00 PKT.)
 */
export const PK_TZ = 'Asia/Karachi';
/** Pakistan has no daylight saving: always UTC+5. */
const PK_OFFSET_MS = 5 * 60 * 60 * 1000;

const dayFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: PK_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** YYYY-MM-DD in Pakistan for the given instant (default: now). */
export function pkDate(at: Date = new Date()): string {
  return dayFmt.format(at);
}

/** Start and end instants of a Pakistan calendar day. */
export function pkDayRange(day: string): { start: Date; end: Date } {
  const [y, m, d] = day.split('-').map(Number);
  if (!y || !m || !d) throw new Error(`Invalid date: ${day}`);
  const start = new Date(Date.UTC(y, m - 1, d) - PK_OFFSET_MS);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000 - 1);
  return { start, end };
}

const timeFmt = new Intl.DateTimeFormat('en-PK', {
  timeZone: PK_TZ,
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});
const dateTimeFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: PK_TZ,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});

export function formatPkTime(at: Date | string | number): string {
  return timeFmt.format(new Date(at));
}

export function formatPkDateTime(at: Date | string | number): string {
  return dateTimeFmt.format(new Date(at));
}
