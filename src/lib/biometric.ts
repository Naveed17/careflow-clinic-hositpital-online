/**
 * Biometric attendance (handover phase 11): read the punch log exported from
 * the device (ZKTeco and similar: one line per punch, user number + date/time),
 * then turn a staff member's punches for one duty into Present / Late /
 * Half day / Absent with late and overtime minutes. Pure, shared by server and tests.
 */
import type { AttendanceStatus, DutyShift } from './hr';

export interface Punch {
  deviceUserId: string;
  /** PKT wall-clock "YYYY-MM-DDTHH:MM" (device clocks are local time). */
  at: string;
}

const pad = (n: number | string) => String(n).padStart(2, '0');

/** One date+time from the common export formats; null when the line has none. */
function readDateTime(s: string): string | null {
  // 2026-11-29 08:05(:12)  or  2026/11/29 08:05
  let m = s.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})[ T]+(\d{1,2}):(\d{2})/);
  if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}T${pad(m[4])}:${m[5]}`;
  // 29/11/2026 08:05  or  29-11-2026 8:05 (day first, as in Pakistan)
  m = s.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})[ T]+(\d{1,2}):(\d{2})/);
  if (m) return `${m[3]}-${pad(m[2])}-${pad(m[1])}T${pad(m[4])}:${m[5]}`;
  return null;
}

/**
 * Parse an exported log. Each line: a user number, then a date and time, in any
 * of the usual separators (tab, comma, spaces). Header and blank lines are skipped.
 */
export function parsePunchLog(text: string): { punches: Punch[]; skipped: number } {
  const punches: Punch[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const at = readDateTime(line);
    const id = line.match(/^\s*"?(\d{1,12})"?[\s,;\t]/)?.[1];
    if (!at || !id) {
      skipped += 1;
      continue;
    }
    const key = `${id}|${at}`;
    if (seen.has(key)) continue;
    seen.add(key);
    punches.push({ deviceUserId: id, at });
  }
  return { punches, skipped };
}

/** Duty times (minutes from midnight; night ends next morning). */
export const SHIFT_TIMES: Record<Exclude<DutyShift, 'off'>, { start: number; end: number }> = {
  morning: { start: 8 * 60, end: 14 * 60 },
  evening: { start: 14 * 60, end: 20 * 60 },
  night: { start: 20 * 60, end: 32 * 60 }, // 08:00 next day
};

const minutesOf = (date: string, at: string) => {
  const day = (Date.parse(`${at.slice(0, 10)}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86400000;
  return day * 1440 + Number(at.slice(11, 13)) * 60 + Number(at.slice(14, 16));
};

export interface DayResult {
  status: AttendanceStatus;
  timeIn?: string; // HH:MM
  timeOut?: string;
  lateMinutes: number;
  overtimeMinutes: number;
  workedMinutes: number;
}

/**
 * One duty from punches: the punches from 3 h before the shift to 6 h after it
 * belong to it. First = in, last = out. Late = in after start + grace. Worked
 * under half the shift = half day. Overtime = time past the shift end (and early
 * arrival is not counted). No punch = absent.
 */
export function dayFromPunches(punches: Punch[], date: string, shift: Exclude<DutyShift, 'off'>, graceMinutes = 15): DayResult {
  const t = SHIFT_TIMES[shift];
  const mins = punches.map((p) => minutesOf(date, p.at)).filter((m) => m >= t.start - 180 && m <= t.end + 360).sort((a, b) => a - b);
  if (mins.length === 0) return { status: 'absent', lateMinutes: 0, overtimeMinutes: 0, workedMinutes: 0 };
  const hhmm = (m: number) => `${pad(Math.floor((((m % 1440) + 1440) % 1440) / 60))}:${pad(((m % 60) + 60) % 60)}`;
  const first = mins[0];
  const last = mins.length > 1 ? mins[mins.length - 1] : null;
  const late = Math.max(0, first - t.start);
  const lateMinutes = late > graceMinutes ? late : 0;
  const worked = last === null ? 0 : Math.max(0, Math.min(last, t.end + 360) - Math.max(first, t.start));
  const overtimeMinutes = last === null ? 0 : Math.max(0, last - t.end);
  const shiftLen = t.end - t.start;
  // A single punch (forgot to punch out): counted, marked by the late rule only.
  const status: AttendanceStatus = last !== null && worked < shiftLen / 2 ? 'half_day' : lateMinutes > 0 ? 'late' : 'present';
  return { status, timeIn: hhmm(first), timeOut: last === null ? undefined : hhmm(last), lateMinutes, overtimeMinutes, workedMinutes: worked };
}

/** Lates turned into unpaid days: every `perDay` lates = 1 day (0 = off). */
export function latesToUnpaidDays(lates: number, perDay: number): number {
  return perDay > 0 ? Math.floor(lates / perDay) : 0;
}

/** Overtime pay in whole rupees. */
export function overtimePay(minutes: number, ratePerHour: number): number {
  return ratePerHour > 0 ? Math.round((minutes / 60) * ratePerHour) : 0;
}

/* ── Live machines (ZKTeco ADMS / push protocol) ─────────── */

/** Serial number as machines send it: letters and digits only, upper case. */
export function normalizeSerial(sn: string | null | undefined): string {
  return String(sn ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/**
 * Reply to the machine's first call (GET /iclock/cdata?SN=…&options=all).
 * Tells it to push attendance in real time, from the last stamp we saved.
 */
export function admsOptions(sn: string, attlogStamp?: string | null): string {
  return [
    `GET OPTION FROM: ${sn}`,
    `ATTLOGStamp=${attlogStamp || 'None'}`,
    'OPERLOGStamp=9999',
    'ATTPHOTOStamp=None',
    'ErrorDelay=60',
    'Delay=30',
    'TransTimes=00:00;14:05',
    'TransInterval=1',
    'TransFlag=TransData AttLog',
    'TimeZone=5',
    'Realtime=1',
    'Encrypt=None',
    '',
  ].join('\n');
}
