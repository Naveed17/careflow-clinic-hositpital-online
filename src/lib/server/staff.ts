import 'server-only';
import mongoose from 'mongoose';
import { z } from 'zod';
import { zMobile, zCnic } from '@/lib/pk';
import { ApiError, type ApiContext } from './api';
import { writeAudit } from './audit';
import { recordCash } from './ledger';
import { withTransaction } from './tx';
import { ATTENDANCE_STATUSES, DUTY_SHIFTS, LEAVE_TYPES, calcPayroll, dateRange, daysInMonth } from '@/lib/hr';
import { dayFromPunches, latesToUnpaidDays, overtimePay, parsePunchLog, SHIFT_TIMES } from '@/lib/biometric';
import { rs } from '@/lib/money';
import { pkDate } from '@/lib/tz';
import { Attendance, DutyRoster, LeaveRequest, Payroll, Punch, Staff, StaffAdvance, type PayrollDoc } from '@/models/Staff';

const oid = z.string().refine((v) => mongoose.isValidObjectId(v), 'invalid id');
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date YYYY-MM-DD');
const monthRx = /^\d{4}-\d{2}$/;
const opt = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));
const payMethod = z.enum(['cash', 'bank', 'easypaisa', 'jazzcash', 'cheque']);

/* ── Staff records ───────────────────────────────────────── */

export const staffSchema = z.object({
  name: z.string().trim().min(2).max(80),
  designation: opt(60),
  phone: zMobile,
  cnic: zCnic,
  address: opt(200),
  joinDate: day.optional(),
  salary: z.coerce.number().min(0).max(10_000_000),
  defaultShift: z.enum(DUTY_SHIFTS).default('morning'),
  deviceUserId: z
    .string()
    .trim()
    .regex(/^\d{1,12}$/, 'device number: digits only')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  overtimeRate: z.coerce.number().min(0).max(100_000).default(0),
  isActive: z.boolean().default(true),
});

export async function listStaff(ctx: ApiContext, all = false) {
  return Staff.find({ businessId: ctx.businessId, ...(all ? {} : { isActive: true }) }).sort({ isActive: -1, name: 1 }).lean();
}

export async function saveStaff(ctx: ApiContext, input: z.infer<typeof staffSchema>, id?: string) {
  ctx.require('canManageStaff');
  if (input.deviceUserId) {
    const taken = await Staff.findOne({ businessId: ctx.businessId, deviceUserId: input.deviceUserId, ...(id ? { _id: { $ne: id } } : {}) }).select('name').lean();
    if (taken) throw new ApiError(409, `Device number ${input.deviceUserId} is already ${taken.name}'s.`);
  }
  const data = { ...input, salary: rs(input.salary), overtimeRate: rs(input.overtimeRate), ...(!input.deviceUserId && id ? { $unset: { deviceUserId: 1 } } : {}) };
  const before = id ? await Staff.findOne({ _id: id, businessId: ctx.businessId }).lean() : null;
  if (id && !before) throw new ApiError(404, 'Staff not found.');
  const doc = id
    ? await Staff.findOneAndUpdate({ _id: id, businessId: ctx.businessId }, data, { new: true })
    : await Staff.create({ businessId: ctx.businessId, branchId: ctx.branchId, ...data });
  if (!doc) throw new ApiError(404, 'Staff not found.');
  await writeAudit(ctx, {
    action: id ? 'staff.update' : 'staff.create',
    entity: 'Staff',
    entityId: String(doc._id),
    entityLabel: doc.name,
    oldValue: before ? { salary: before.salary, isActive: before.isActive } : undefined,
    newValue: { salary: doc.salary, isActive: doc.isActive },
  });
  return doc;
}

/* ── Attendance ──────────────────────────────────────────── */

export async function attendanceFor(ctx: ApiContext, date: string) {
  const [staff, marks, roster] = await Promise.all([
    listStaff(ctx),
    Attendance.find({ businessId: ctx.businessId, date }).lean(),
    DutyRoster.find({ businessId: ctx.businessId, date }).lean(),
  ]);
  return staff.map((s) => {
    const m = marks.find((x) => String(x.staffId) === String(s._id));
    const r = roster.find((x) => String(x.staffId) === String(s._id));
    return { staffId: String(s._id), name: s.name, designation: s.designation, shift: r?.shift ?? s.defaultShift, status: m?.status ?? null, timeIn: m?.timeIn, timeOut: m?.timeOut, note: m?.note, source: m?.source, lateMinutes: m?.lateMinutes, overtimeMinutes: m?.overtimeMinutes, deviceUserId: s.deviceUserId };
  });
}

export const attendanceSchema = z.object({
  date: day,
  entries: z
    .array(z.object({ staffId: oid, status: z.enum(ATTENDANCE_STATUSES), timeIn: opt(5), timeOut: opt(5), note: opt(200) }))
    .min(1)
    .max(500),
});

export async function saveAttendance(ctx: ApiContext, input: z.infer<typeof attendanceSchema>) {
  ctx.require('canManageStaff');
  if (input.date > pkDate()) throw new ApiError(400, 'Attendance cannot be marked for a future date.');
  await Attendance.bulkWrite(
    input.entries.map((e) => ({
      updateOne: {
        filter: { businessId: ctx.businessId, staffId: e.staffId, date: input.date },
        update: { $set: { status: e.status, timeIn: e.timeIn, timeOut: e.timeOut, note: e.note, byName: ctx.user.name, source: 'manual' } },
        upsert: true,
      },
    })) as never,
  );
  await writeAudit(ctx, { action: 'staff.attendance', entity: 'Attendance', entityLabel: input.date, newValue: { marked: input.entries.length } });
  return { saved: input.entries.length };
}

/* ── Duty roster ─────────────────────────────────────────── */

export async function rosterFor(ctx: ApiContext, from: string, days = 7) {
  const dates = dateRange(from, new Date(Date.parse(`${from}T00:00:00Z`) + (days - 1) * 86400000).toISOString().slice(0, 10));
  const [staff, rows] = await Promise.all([
    listStaff(ctx),
    DutyRoster.find({ businessId: ctx.businessId, date: { $gte: dates[0], $lte: dates.at(-1)! } }).lean(),
  ]);
  return {
    dates,
    staff: staff.map((s) => ({
      staffId: String(s._id),
      name: s.name,
      designation: s.designation,
      shifts: dates.map((d) => rows.find((r) => String(r.staffId) === String(s._id) && r.date === d)?.shift ?? s.defaultShift),
    })),
  };
}

export const rosterSchema = z.object({
  entries: z.array(z.object({ staffId: oid, date: day, shift: z.enum(DUTY_SHIFTS) })).min(1).max(2000),
});

export async function saveRoster(ctx: ApiContext, input: z.infer<typeof rosterSchema>) {
  ctx.require('canManageStaff');
  await DutyRoster.bulkWrite(
    input.entries.map((e) => ({
      updateOne: { filter: { businessId: ctx.businessId, staffId: e.staffId, date: e.date }, update: { $set: { shift: e.shift } }, upsert: true },
    })) as never,
  );
  return { saved: input.entries.length };
}

/** Who is on duty now (morning 8–2, evening 2–8, night 8pm–8am). */
export async function onDutyNow(ctx: ApiContext) {
  const now = new Date(Date.now() + 5 * 3600000); // PKT
  const h = now.getUTCHours();
  const shift = h >= 8 && h < 14 ? 'morning' : h >= 14 && h < 20 ? 'evening' : 'night';
  // Night after midnight belongs to yesterday's roster.
  const date = shift === 'night' && h < 8 ? new Date(now.getTime() - 86400000).toISOString().slice(0, 10) : now.toISOString().slice(0, 10);
  const r = await rosterFor(ctx, date, 1);
  return { shift, date, staff: r.staff.filter((s) => s.shifts[0] === shift).map((s) => ({ name: s.name, designation: s.designation })) };
}

/* ── Leave ───────────────────────────────────────────────── */

export const leaveSchema = z.object({ staffId: oid, from: day, to: day, type: z.enum(LEAVE_TYPES), reason: opt(300) });

export async function listLeave(ctx: ApiContext, status?: string | null) {
  const filter: Record<string, unknown> = { businessId: ctx.businessId };
  if (status) filter.status = status;
  return LeaveRequest.find(filter).sort({ createdAt: -1 }).limit(300).lean();
}

export async function createLeave(ctx: ApiContext, input: z.infer<typeof leaveSchema>) {
  if (input.to < input.from) throw new ApiError(400, '"To" must be on or after "From".');
  const staff = await Staff.findOne({ _id: input.staffId, businessId: ctx.businessId }).lean();
  if (!staff) throw new ApiError(404, 'Staff not found.');
  // Staff may request only their own leave; managers for anyone.
  if (!ctx.session.sessionUser.permissions.canManageStaff && String(staff.userId) !== String(ctx.user.id)) throw new ApiError(403, 'You can request leave only for yourself.');
  const doc = await LeaveRequest.create({ businessId: ctx.businessId, ...input, staffName: staff.name, days: dateRange(input.from, input.to).length });
  await writeAudit(ctx, { action: 'leave.request', entity: 'LeaveRequest', entityId: String(doc._id), entityLabel: `${staff.name} ${input.from}→${input.to}` });
  return doc;
}

export const decideSchema = z.object({ approve: z.boolean() });

/** Approve → those days are marked "leave" in attendance. */
export async function decideLeave(ctx: ApiContext, id: string, input: z.infer<typeof decideSchema>) {
  ctx.require('canManageStaff');
  const doc = await LeaveRequest.findOne({ _id: id, businessId: ctx.businessId });
  if (!doc) throw new ApiError(404, 'Leave request not found.');
  if (doc.status !== 'pending') throw new ApiError(400, `Already ${doc.status}.`);
  doc.status = input.approve ? 'approved' : 'rejected';
  doc.decidedByName = ctx.user.name;
  doc.decidedAt = new Date();
  await doc.save();
  if (input.approve) {
    await Attendance.bulkWrite(
      dateRange(doc.from, doc.to).map((d) => ({
        updateOne: {
          filter: { businessId: ctx.businessId, staffId: doc.staffId, date: d },
          update: { $set: { status: 'leave', note: `${doc.type} leave`, byName: ctx.user.name } },
          upsert: true,
        },
      })) as never,
    );
  }
  await writeAudit(ctx, { action: `leave.${doc.status}`, entity: 'LeaveRequest', entityId: String(doc._id), entityLabel: `${doc.staffName} ${doc.from}→${doc.to}` });
  return doc;
}

/* ── Advances ────────────────────────────────────────────── */

export const advanceSchema = z.object({ staffId: oid, amount: z.coerce.number().min(1).max(10_000_000), method: payMethod, note: opt(200) });

export async function listAdvances(ctx: ApiContext, staffId?: string | null) {
  return StaffAdvance.find({ businessId: ctx.businessId, ...(staffId ? { staffId } : {}) }).sort({ createdAt: -1 }).limit(300).lean();
}

export async function giveAdvance(ctx: ApiContext, input: z.infer<typeof advanceSchema>) {
  ctx.require('canManageStaff');
  const doc = await withTransaction(async (session) => {
    const staff = await Staff.findOne({ _id: input.staffId, businessId: ctx.businessId }).session(session ?? null).lean();
    if (!staff) throw new ApiError(404, 'Staff not found.');
    const [a] = (await StaffAdvance.create(
      [{ businessId: ctx.businessId, staffId: staff._id, staffName: staff.name, date: pkDate(), amount: rs(input.amount), method: input.method, note: input.note, byName: ctx.user.name }] as never,
      { session },
    )) as unknown as { _id: mongoose.Types.ObjectId; amount: number; staffName: string }[];
    await recordCash(ctx, { direction: 'out', amount: a.amount, method: input.method, category: 'expense', kind: 'staff_advance', source: { model: 'StaffAdvance', id: a._id, label: staff.name }, note: input.note }, session);
    return a;
  });
  await writeAudit(ctx, { action: 'staff.advance', entity: 'StaffAdvance', entityId: String(doc._id), entityLabel: doc.staffName, newValue: doc.amount });
  return doc;
}

async function outstandingAdvance(ctx: ApiContext, staffId: mongoose.Types.ObjectId | string) {
  const rows = await StaffAdvance.find({ businessId: ctx.businessId, staffId }).lean();
  return rs(rows.reduce((s, a) => s + a.amount - (a.recovered ?? 0), 0));
}

/* ── Payroll ─────────────────────────────────────────────── */

/** Builds or refreshes draft salaries for every active staff member (paid ones stay as they are). */
export async function payrollFor(ctx: ApiContext, month: string, regenerate: boolean) {
  if (!monthRx.test(month)) throw new ApiError(400, 'Month must be YYYY-MM.');
  if (regenerate) {
    ctx.require('canManageStaff');
    const from = `${month}-01`;
    const to = `${month}-${String(daysInMonth(month)).padStart(2, '0')}`;
    const [staff, marks, leaves, existing] = await Promise.all([
      listStaff(ctx),
      Attendance.find({ businessId: ctx.businessId, date: { $gte: from, $lte: to } }).lean(),
      LeaveRequest.find({ businessId: ctx.businessId, status: 'approved', type: 'unpaid', from: { $lte: to }, to: { $gte: from } }).lean(),
      Payroll.find({ businessId: ctx.businessId, month }).lean(),
    ]);
    for (const s of staff) {
      const prev = existing.find((p) => String(p.staffId) === String(s._id));
      if (prev?.status === 'paid') continue;
      const mine = marks.filter((m) => String(m.staffId) === String(s._id));
      const count = (st: string) => mine.filter((m) => m.status === st).length;
      const unpaidLeaveDays = leaves
        .filter((l) => String(l.staffId) === String(s._id))
        .reduce((n, l) => n + dateRange(l.from < from ? from : l.from, l.to > to ? to : l.to).length, 0);
      const absent = count('absent');
      const halfDays = count('half_day');
      // Phase 11: late days (from the device or marked) can cost a day; overtime is paid per hour.
      const lateCount = count('late');
      const lateDays = latesToUnpaidDays(lateCount, ctx.business.settings?.latesPerDayCut ?? 0);
      const otMinutes = mine.reduce((n, m) => n + (m.overtimeMinutes ?? 0), 0);
      const otPay = overtimePay(otMinutes, s.overtimeRate ?? 0);
      const unpaidDays = absent + halfDays / 2 + unpaidLeaveDays + lateDays;
      const owed = await outstandingAdvance(ctx, s._id);
      const calc = calcPayroll({
        baseSalary: s.salary,
        month,
        unpaidDays,
        allowance: prev?.allowance,
        bonus: prev?.bonus,
        otherDeduction: prev?.otherDeduction,
        advanceOutstanding: owed,
        advanceDeduction: prev ? prev.advanceDeduction : undefined,
        overtimePay: otPay,
      });
      await Payroll.updateOne(
        { businessId: ctx.businessId, staffId: s._id, month },
        {
          $set: {
            staffName: s.name,
            designation: s.designation,
            baseSalary: s.salary,
            daysInMonth: calc.daysInMonth,
            present: count('present') + count('late'),
            absent,
            halfDays,
            leaveDays: count('leave'),
            unpaidLeaveDays,
            unpaidDays,
            absentDeduction: calc.absentDeduction,
            advanceDeduction: calc.advanceDeduction,
            lateCount,
            lateDays,
            overtimeMinutes: otMinutes,
            overtimePay: otPay,
            gross: calc.gross,
            net: calc.net,
            status: 'draft',
          },
        },
        { upsert: true },
      );
    }
  }
  return Payroll.find({ businessId: ctx.businessId, month }).sort({ staffName: 1 }).lean();
}

export const payrollEditSchema = z.object({
  allowance: z.coerce.number().min(0).max(10_000_000).default(0),
  bonus: z.coerce.number().min(0).max(10_000_000).default(0),
  otherDeduction: z.coerce.number().min(0).max(10_000_000).default(0),
  advanceDeduction: z.coerce.number().min(0).max(10_000_000).default(0),
  note: opt(200),
});

export async function editPayroll(ctx: ApiContext, id: string, input: z.infer<typeof payrollEditSchema>) {
  ctx.require('canManageStaff');
  const p = await Payroll.findOne({ _id: id, businessId: ctx.businessId });
  if (!p) throw new ApiError(404, 'Salary not found.');
  if (p.status === 'paid') throw new ApiError(400, 'Already paid.');
  const calc = calcPayroll({ baseSalary: p.baseSalary, month: p.month, unpaidDays: p.unpaidDays, ...input, overtimePay: p.overtimePay ?? 0, advanceOutstanding: await outstandingAdvance(ctx, p.staffId) });
  Object.assign(p, { allowance: rs(input.allowance), bonus: rs(input.bonus), otherDeduction: rs(input.otherDeduction), note: input.note, advanceDeduction: calc.advanceDeduction, gross: calc.gross, net: calc.net });
  await p.save();
  return p;
}

export const payPayrollSchema = z.object({ method: payMethod });

/** Pays the salary: cash out (expense), advance recovery applied oldest first. */
export async function payPayroll(ctx: ApiContext, id: string, input: z.infer<typeof payPayrollSchema>) {
  ctx.require('canManageStaff');
  const paid = await withTransaction(async (session) => {
    const p = await Payroll.findOne({ _id: id, businessId: ctx.businessId }).session(session ?? null);
    if (!p) throw new ApiError(404, 'Salary not found.');
    if (p.status === 'paid') throw new ApiError(400, 'Already paid.');
    let left = rs(p.advanceDeduction);
    if (left > 0) {
      const open = await StaffAdvance.find({ businessId: ctx.businessId, staffId: p.staffId }).sort({ createdAt: 1 }).session(session ?? null);
      if (left > open.reduce((s, a) => s + a.amount - (a.recovered ?? 0), 0)) throw new ApiError(400, 'Advance deduction is more than what is owed. Refresh the payroll.');
      for (const a of open) {
        const take = Math.min(left, a.amount - (a.recovered ?? 0));
        if (take <= 0) continue;
        a.recovered = (a.recovered ?? 0) + take;
        await a.save({ session });
        left -= take;
        if (left === 0) break;
      }
    }
    p.status = 'paid';
    p.method = input.method;
    p.paidAt = new Date();
    p.paidByName = ctx.user.name;
    await p.save({ session });
    await recordCash(ctx, { direction: 'out', amount: p.net, method: input.method, category: 'expense', kind: 'salary', source: { model: 'Payroll', id: p._id, label: `${p.staffName} ${p.month}` } }, session);
    return p as unknown as PayrollDoc;
  });
  await writeAudit(ctx, { action: 'payroll.pay', entity: 'Payroll', entityId: String(paid._id), entityLabel: `${paid.staffName} ${paid.month}`, newValue: { net: paid.net, method: paid.method } });
  return paid;
}

/* ── Biometric (phase 11) ────────────────────────────────── */

export const punchImportSchema = z.object({ text: z.string().min(5).max(5_000_000) });

/**
 * Store the punches from a device export (text / CSV). Known device numbers are
 * matched to staff; repeated punches are ignored, so the same file can be
 * imported twice safely.
 */
export async function importPunches(ctx: ApiContext, input: z.infer<typeof punchImportSchema>) {
  ctx.require('canManageStaff');
  const { punches, skipped } = parsePunchLog(input.text);
  if (punches.length === 0) throw new ApiError(400, 'No punches found. Each line needs the device user number and a date and time.');
  const staff = await Staff.find({ businessId: ctx.businessId, deviceUserId: { $in: [...new Set(punches.map((p) => p.deviceUserId))] } }).select('deviceUserId').lean();
  const byDevice = new Map(staff.map((x) => [x.deviceUserId!, x._id]));
  const batchId = new mongoose.Types.ObjectId().toHexString();
  let saved = 0;
  try {
    const r = await Punch.insertMany(
      punches.map((p) => ({ businessId: ctx.businessId, branchId: ctx.branchId, deviceUserId: p.deviceUserId, staffId: byDevice.get(p.deviceUserId), at: p.at, batchId })),
      { ordered: false },
    );
    saved = r.length;
  } catch (err) {
    // Duplicate punches (already imported) are fine; anything else is a real error.
    const e = err as { code?: number; insertedDocs?: unknown[]; writeErrors?: { code?: number }[]; result?: { insertedCount?: number } };
    const onlyDupes = (e.writeErrors ?? []).every((w) => w.code === 11000) || e.code === 11000;
    if (!onlyDupes) throw err;
    saved = e.insertedDocs?.length ?? e.result?.insertedCount ?? 0;
  }
  const dates = punches.map((p) => p.at.slice(0, 10)).sort();
  const unknown = [...new Set(punches.filter((p) => !byDevice.has(p.deviceUserId)).map((p) => p.deviceUserId))];
  await writeAudit(ctx, { action: 'staff.punch_import', entity: 'Punch', entityLabel: `${dates[0]} → ${dates.at(-1)}`, newValue: { punches: punches.length, saved, unknown } });
  return { punches: punches.length, saved, duplicates: punches.length - saved, skippedLines: skipped, unknownDeviceIds: unknown, from: dates[0], to: dates.at(-1)! };
}

export const punchApplySchema = z.object({ from: day, to: day });

/**
 * Turn punches into attendance for the dates given: each staff member's duty
 * (roster, else usual shift) → Present / Late / Half day / Absent with late and
 * overtime minutes. Days marked by hand (and leave) are never overwritten; off
 * days are skipped; a duty that has not ended yet is left alone.
 */
export async function applyPunches(ctx: ApiContext, input: z.infer<typeof punchApplySchema>) {
  ctx.require('canManageStaff');
  if (input.to < input.from) throw new ApiError(400, '"To" is before "from".');
  if (dateRange(input.from, input.to).length > 62) throw new ApiError(400, 'Apply at most two months at a time.');
  const summary = await markFromPunches(ctx.businessId, ctx.business.settings?.lateGraceMinutes ?? 15, input.from, input.to);
  if (!summary) throw new ApiError(400, 'No staff has a device number yet (Staff → edit → Device no.).');
  await writeAudit(ctx, { action: 'staff.punch_apply', entity: 'Attendance', entityLabel: `${input.from} → ${input.to}`, newValue: summary });
  return summary;
}

/**
 * The marking itself, without a logged-in user: used by the button above and by
 * live machines (auto-mark). Returns null when no staff has a device number.
 */
export async function markFromPunches(businessId: mongoose.Types.ObjectId, grace: number, from: string, to: string) {
  const dates = dateRange(from, to);
  const input = { from, to };
  const ctx = { businessId };
  const staff = (await Staff.find({ businessId, isActive: true }).lean()).filter((s) => s.deviceUserId);
  if (staff.length === 0) return null;
  const ids = staff.map((s) => s._id);
  // Punches that came in before the staff member had a device number (live machine, or an earlier import).
  await Punch.bulkWrite(
    staff.map((x) => ({ updateMany: { filter: { businessId: ctx.businessId, deviceUserId: x.deviceUserId, staffId: { $exists: false } }, update: { $set: { staffId: x._id } } } })),
  );
  const nextDay = new Date(Date.parse(`${input.to}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
  const [punches, roster, marks] = await Promise.all([
    Punch.find({ businessId: ctx.businessId, staffId: { $in: ids }, at: { $gte: `${input.from}T00:00`, $lte: `${nextDay}T23:59` } }).lean(),
    DutyRoster.find({ businessId: ctx.businessId, staffId: { $in: ids }, date: { $gte: input.from, $lte: input.to } }).lean(),
    Attendance.find({ businessId: ctx.businessId, staffId: { $in: ids }, date: { $gte: input.from, $lte: input.to } }).lean(),
  ]);
  const nowMin = (() => {
    const d = new Date(Date.now() + 5 * 3600000);
    return { date: d.toISOString().slice(0, 10), min: d.getUTCHours() * 60 + d.getUTCMinutes() };
  })();
  const ops: unknown[] = [];
  const summary = { present: 0, late: 0, half_day: 0, absent: 0, kept: 0, off: 0, pending: 0 };
  for (const s of staff) {
    const mine = punches.filter((p) => String(p.staffId) === String(s._id));
    for (const d of dates) {
      const shift = roster.find((r) => String(r.staffId) === String(s._id) && r.date === d)?.shift ?? s.defaultShift;
      if (shift === 'off') {
        summary.off += 1;
        continue;
      }
      const existing = marks.find((m) => String(m.staffId) === String(s._id) && m.date === d);
      if (existing && existing.source !== 'biometric') {
        summary.kept += 1;
        continue;
      }
      // Duty still running (or in the future): wait.
      const endDay = new Date(Date.parse(`${d}T00:00:00Z`) + Math.floor(SHIFT_TIMES[shift].end / 1440) * 86400000).toISOString().slice(0, 10);
      const endMin = SHIFT_TIMES[shift].end % 1440;
      if (endDay > nowMin.date || (endDay === nowMin.date && endMin > nowMin.min)) {
        summary.pending += 1;
        continue;
      }
      const r = dayFromPunches(mine, d, shift, grace);
      summary[r.status as 'present' | 'late' | 'half_day' | 'absent'] += 1;
      ops.push({
        updateOne: {
          filter: { businessId: ctx.businessId, staffId: s._id, date: d },
          update: { $set: { status: r.status, timeIn: r.timeIn, timeOut: r.timeOut, lateMinutes: r.lateMinutes, overtimeMinutes: r.overtimeMinutes, source: 'biometric', byName: 'Biometric' } },
          upsert: true,
        },
      });
    }
  }
  if (ops.length) await Attendance.bulkWrite(ops as never);
  return summary;
}
