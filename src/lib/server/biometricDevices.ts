import 'server-only';
import mongoose from 'mongoose';
import { z } from 'zod';
import { ApiError, type ApiContext } from './api';
import { writeAudit } from './audit';
import { connectDb } from './db';
import { normalizeSerial, parsePunchLog, type Punch as PunchLine } from '@/lib/biometric';
import { BiometricDevice } from '@/models/BiometricDevice';
import { Business } from '@/models/Business';
import { Punch, Staff } from '@/models/Staff';
import { addDays } from '@/lib/pharmacy';
import { pkDate } from '@/lib/tz';
import { markFromPunches } from './staff';

/* ── Registration (Staff → Attendance → Machines) ── */

export const deviceSchema = z.object({
  name: z.string().trim().min(2).max(60),
  serialNumber: z
    .string()
    .transform((v) => normalizeSerial(v))
    .refine((v) => v.length >= 6 && v.length <= 40, 'serial number looks wrong (see the sticker or Menu → System Info)'),
  isActive: z.boolean().default(true),
  autoMark: z.boolean().default(true),
});

export async function listDevices(ctx: ApiContext) {
  const rows = await BiometricDevice.find({ businessId: ctx.businessId }).sort({ name: 1 }).lean();
  return rows.map((d) => ({
    _id: String(d._id),
    name: d.name,
    serialNumber: d.serialNumber,
    isActive: d.isActive,
    lastSeenAt: d.lastSeenAt ?? null,
    lastPunchAt: d.lastPunchAt ?? null,
    lastIp: d.lastIp ?? null,
    punchesReceived: d.punchesReceived ?? 0,
    autoMark: d.autoMark !== false,
    lastAutoMarkAt: d.lastAutoMarkAt ?? null,
  }));
}

export async function saveDevice(ctx: ApiContext, input: z.infer<typeof deviceSchema>, id?: string) {
  ctx.require('canManageStaff');
  try {
    const doc = id
      ? await BiometricDevice.findOneAndUpdate({ _id: id, businessId: ctx.businessId }, { $set: input }, { new: true })
      : await BiometricDevice.create({ businessId: ctx.businessId, branchId: ctx.branchId, ...input });
    if (!doc) throw new ApiError(404, 'Machine not found.');
    await writeAudit(ctx, { action: id ? 'biometric.device_update' : 'biometric.device_add', entity: 'BiometricDevice', entityId: String(doc._id), entityLabel: `${doc.name} (${doc.serialNumber})` });
    return { ok: true };
  } catch (err) {
    if ((err as { code?: number }).code === 11000) throw new ApiError(409, 'This serial number is already registered.');
    throw err;
  }
}

export async function deleteDevice(ctx: ApiContext, id: string) {
  ctx.require('canManageStaff');
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid machine.');
  const d = await BiometricDevice.findOneAndDelete({ _id: id, businessId: ctx.businessId }).lean();
  if (!d) throw new ApiError(404, 'Machine not found.');
  await writeAudit(ctx, { action: 'biometric.device_remove', entity: 'BiometricDevice', entityId: id, entityLabel: `${d.name} (${d.serialNumber})` });
  return { ok: true };
}

/* ── What the machine calls (no login: the serial number identifies it) ── */

/** The registered, active machine for this serial, with last-seen updated; null if unknown. */
export async function deviceForSerial(sn: string, ip: string | null, firmware?: string | null) {
  const serial = normalizeSerial(sn);
  if (!serial) return null;
  await connectDb();
  return BiometricDevice.findOneAndUpdate(
    { serialNumber: serial, isActive: true },
    { $set: { lastSeenAt: new Date(), ...(ip ? { lastIp: ip } : {}), ...(firmware ? { firmware } : {}) } },
    { new: true },
  ).lean();
}

/** Save pushed punches for the machine's hospital/branch. Repeats are ignored. Returns how many lines were read. */
export async function receivePunches(device: { _id: mongoose.Types.ObjectId; businessId: mongoose.Types.ObjectId; branchId: mongoose.Types.ObjectId }, body: string, stamp?: string | null) {
  const { punches } = parsePunchLog(body);
  let saved = 0;
  if (punches.length) {
    saved = await insertPunches(device.businessId, device.branchId, punches, `device:${device._id}`);
  }
  await BiometricDevice.updateOne(
    { _id: device._id },
    { $set: { ...(punches.length ? { lastPunchAt: new Date() } : {}), ...(stamp ? { attlogStamp: stamp } : {}) }, $inc: { punchesReceived: saved } },
  );
  if (saved > 0) {
    const first = punches.map((p) => p.at.slice(0, 10)).sort()[0];
    await autoMark(device, true, first);
  }
  return { read: punches.length, saved };
}

const AUTO_EVERY_MS = 15 * 60_000;

/**
 * Punches → attendance without anyone pressing a button. Runs after new punches
 * (from the day before the oldest one) and, when the machine checks in, at most
 * every 15 minutes for yesterday and today, so finished duties and absences are
 * marked even when nobody punches. Hand marks and leave are never touched.
 * Errors are logged, never thrown: the punches are already safe.
 */
export async function autoMark(device: { _id: mongoose.Types.ObjectId; businessId: mongoose.Types.ObjectId; autoMark?: boolean }, force = false, fromDate?: string) {
  if (device.autoMark === false) return;
  try {
    const now = new Date();
    // Claim the run atomically so two calls at once do not both mark.
    const claimed = await BiometricDevice.findOneAndUpdate(
      force ? { _id: device._id } : { _id: device._id, $or: [{ lastAutoMarkAt: { $exists: false } }, { lastAutoMarkAt: { $lt: new Date(now.getTime() - AUTO_EVERY_MS) } }] },
      { $set: { lastAutoMarkAt: now } },
    ).lean();
    if (!claimed) return;
    const today = pkDate();
    // Yesterday (night duties end this morning), or the day before the oldest new punch;
    // never more than two months back (old punches the machine was still holding).
    const candidates = [addDays(today, -1), ...(fromDate ? [addDays(fromDate, -1)] : [])].sort();
    const from = candidates[0] < addDays(today, -61) ? addDays(today, -61) : candidates[0];
    const business = await Business.findById(device.businessId).select('settings.lateGraceMinutes').lean();
    await markFromPunches(device.businessId, business?.settings?.lateGraceMinutes ?? 15, from, today);
  } catch (err) {
    console.error('[iclock] auto-mark', String(device._id), err);
  }
}

/** Insert punches, matching staff by device number; duplicates are skipped. */
export async function insertPunches(businessId: mongoose.Types.ObjectId, branchId: mongoose.Types.ObjectId, punches: PunchLine[], batchId: string) {
  const staff = await Staff.find({ businessId, deviceUserId: { $in: [...new Set(punches.map((p) => p.deviceUserId))] } }).select('deviceUserId').lean();
  const byDevice = new Map(staff.map((x) => [x.deviceUserId!, x._id]));
  try {
    const r = await Punch.insertMany(
      punches.map((p) => ({ businessId, branchId, deviceUserId: p.deviceUserId, staffId: byDevice.get(p.deviceUserId), at: p.at, batchId })),
      { ordered: false },
    );
    return r.length;
  } catch (err) {
    const e = err as { code?: number; insertedDocs?: unknown[]; writeErrors?: { code?: number }[]; result?: { insertedCount?: number } };
    const onlyDupes = (e.writeErrors ?? []).every((w) => w.code === 11000) || e.code === 11000;
    if (!onlyDupes) throw err;
    return e.insertedDocs?.length ?? e.result?.insertedCount ?? 0;
  }
}
