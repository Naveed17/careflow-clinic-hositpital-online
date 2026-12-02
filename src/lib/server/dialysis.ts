import 'server-only';
import mongoose from 'mongoose';
import { z } from 'zod';
import { zCnic } from '@/lib/pk';
import { ApiError, type ApiContext } from './api';
import { writeAudit } from './audit';
import { createToken, createTokenSchema } from './opd';
import { nextDialyzerUse, weekdayOf } from '@/lib/procedures';
import { PAYMENT_METHODS } from '@/lib/money';
import { padToken } from '@/lib/opd';
import { pkDate } from '@/lib/tz';
import { DialysisSchedule, DialysisSession } from '@/models/Dialysis';
import { Patient } from '@/models/Patient';
import { OtRoom } from '@/models/Procedure';
import { Service } from '@/models/Service';

/** Dialysis unit (handover phase 8). Chairs / machines are rooms with unit "dialysis". */

const oid = z.string().refine((v) => mongoose.isValidObjectId(v), 'invalid id');
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'time HH:MM');
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));
export const DIALYSIS_SERVICE = 'Dialysis session';

async function loadChair(ctx: ApiContext, chairId: string) {
  const chair = await OtRoom.findOne({ _id: chairId, businessId: ctx.businessId, branchId: ctx.branchId, unit: 'dialysis', isActive: true }).lean();
  if (!chair) throw new ApiError(404, 'Dialysis chair not found. Add chairs in Bed Board → setup (unit: Dialysis).');
  return chair;
}

export async function dialysisSetup(ctx: ApiContext) {
  const [chairs, schedules, service] = await Promise.all([
    OtRoom.find({ businessId: ctx.businessId, branchId: ctx.branchId, unit: 'dialysis', isActive: true }).sort({ name: 1 }).lean(),
    DialysisSchedule.find({ businessId: ctx.businessId, branchId: ctx.branchId, isActive: true }).sort({ time: 1 }).lean(),
    Service.findOne({ businessId: ctx.businessId, name: DIALYSIS_SERVICE }).select('price isActive').lean(),
  ]);
  return { chairs, schedules, sessionPrice: service?.isActive ? service.price : null };
}

export const scheduleSchema = z.object({
  patientId: oid,
  chairId: oid,
  days: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  time: hhmm,
  durationMin: z.coerce.number().int().min(60).max(600).default(240),
  payer: z.object({ type: z.enum(['cash', 'govt_card']).default('cash'), cnic: zCnic }).default({ type: 'cash', cnic: undefined }),
  note: text(200),
});

/** Same chair, same weekday, overlapping time → clash. */
async function checkClash(ctx: ApiContext, chairId: string, days: number[], time: string, durationMin: number, exceptId?: string) {
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  const others = await DialysisSchedule.find({ businessId: ctx.businessId, chairId, isActive: true, days: { $in: days }, ...(exceptId ? { _id: { $ne: exceptId } } : {}) }).lean();
  const a = toMin(time);
  const clash = others.find((o) => a < toMin(o.time) + o.durationMin && toMin(o.time) < a + durationMin);
  if (clash) throw new ApiError(409, `Chair is taken then by ${clash.patientName} (${clash.time}).`);
}

export async function saveSchedule(ctx: ApiContext, input: z.infer<typeof scheduleSchema>, id?: string) {
  const [patient, chair] = await Promise.all([Patient.findOne({ _id: input.patientId, businessId: ctx.businessId, isDeleted: false }).lean(), loadChair(ctx, input.chairId)]);
  if (!patient) throw new ApiError(404, 'Patient not found.');
  await checkClash(ctx, input.chairId, input.days, input.time, input.durationMin, id);
  const data = { ...input, days: [...new Set(input.days)].sort(), patientName: patient.name, mrNumber: patient.mrNumber, chairName: chair.name };
  const doc = id
    ? await DialysisSchedule.findOneAndUpdate({ _id: id, businessId: ctx.businessId, branchId: ctx.branchId }, data, { new: true })
    : await DialysisSchedule.create({ businessId: ctx.businessId, branchId: ctx.branchId, ...data });
  if (!doc) throw new ApiError(404, 'Schedule not found.');
  await writeAudit(ctx, { action: id ? 'dialysis.schedule_update' : 'dialysis.schedule', entity: 'DialysisSchedule', entityId: String(doc._id), entityLabel: `${patient.name} · ${chair.name} · ${data.days.join(',')} ${input.time}` });
  return doc;
}

export async function stopSchedule(ctx: ApiContext, id: string) {
  const doc = await DialysisSchedule.findOneAndUpdate({ _id: id, businessId: ctx.businessId, branchId: ctx.branchId }, { isActive: false }, { new: true });
  if (!doc) throw new ApiError(404, 'Schedule not found.');
  // Future sessions not done yet go away with it.
  await DialysisSession.deleteMany({ scheduleId: doc._id, status: 'scheduled', date: { $gt: pkDate() } });
  return doc;
}

/** The day's list: sessions from every active schedule on that weekday (made on first look), plus extra ones. */
export async function dialysisDay(ctx: ApiContext, date: string) {
  const wd = weekdayOf(date);
  const schedules = await DialysisSchedule.find({ businessId: ctx.businessId, branchId: ctx.branchId, isActive: true, days: wd }).lean();
  if (schedules.length) {
    await DialysisSession.bulkWrite(
      schedules.map((s) => ({
        updateOne: {
          filter: { scheduleId: s._id, date },
          update: {
            $setOnInsert: { businessId: ctx.businessId, branchId: ctx.branchId, scheduleId: s._id, patientId: s.patientId, patientName: s.patientName, mrNumber: s.mrNumber, chairId: s.chairId, chairName: s.chairName, date, time: s.time, status: 'scheduled' },
          },
          upsert: true,
        },
      })) as never,
    );
  }
  const sessions = await DialysisSession.find({ businessId: ctx.businessId, branchId: ctx.branchId, date }).sort({ time: 1, chairName: 1 }).lean();
  // Last finished session per patient: dialyzer label / use count and dry-weight trend.
  const last = await DialysisSession.aggregate<{ _id: mongoose.Types.ObjectId; dialyzerId?: string; dialyzerUse?: number; postWeight?: number; date: string }>([
    { $match: { businessId: new mongoose.Types.ObjectId(String(ctx.businessId)), patientId: { $in: sessions.map((s) => s.patientId) }, status: 'done', date: { $lt: date } } },
    { $sort: { date: -1 } },
    { $group: { _id: '$patientId', dialyzerId: { $first: '$dialyzerId' }, dialyzerUse: { $first: '$dialyzerUse' }, postWeight: { $first: '$postWeight' }, date: { $first: '$date' } } },
  ]);
  return sessions.map((s) => ({ ...s, last: last.find((l) => String(l._id) === String(s.patientId)) ?? null }));
}

export const extraSchema = z.object({ patientId: oid, chairId: oid, date: day, time: hhmm, note: text(200) });

export async function addExtraSession(ctx: ApiContext, input: z.infer<typeof extraSchema>) {
  const [patient, chair] = await Promise.all([Patient.findOne({ _id: input.patientId, businessId: ctx.businessId, isDeleted: false }).lean(), loadChair(ctx, input.chairId)]);
  if (!patient) throw new ApiError(404, 'Patient not found.');
  return DialysisSession.create({ businessId: ctx.businessId, branchId: ctx.branchId, patientId: patient._id, patientName: patient.name, mrNumber: patient.mrNumber, chairId: chair._id, chairName: chair.name, date: input.date, time: input.time, notes: input.note });
}

export const completeSchema = z.object({
  preWeight: z.coerce.number().min(1).max(300),
  postWeight: z.coerce.number().min(1).max(300),
  preBp: z.string().trim().min(3).max(20),
  postBp: z.string().trim().min(3).max(20),
  ufVolumeMl: z.coerce.number().int().min(0).max(10000).optional(),
  dialyzerId: z.string().trim().min(1).max(40),
  newDialyzer: z.boolean().default(false),
  kit: text(120),
  notes: text(500),
  payment: z.object({ method: z.enum(PAYMENT_METHODS).default('cash'), amount: z.coerce.number().min(0).optional() }).default({ method: 'cash' }),
});

/**
 * Session done: vitals and weights, dialyzer reuse count (a reused dialyzer past
 * the limit must be changed), and the bill as an OPD token with the
 * "Dialysis session" service (cash / Sehat Card as on the schedule).
 */
export async function completeSession(ctx: ApiContext, id: string, input: z.infer<typeof completeSchema>) {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid session.');
  const s = await DialysisSession.findOne({ _id: id, businessId: ctx.businessId, branchId: ctx.branchId });
  if (!s) throw new ApiError(404, 'Session not found.');
  if (s.status !== 'scheduled') throw new ApiError(400, `Session already ${s.status}.`);
  if (s.date > pkDate()) throw new ApiError(400, 'This session is in the future.');
  const service = await Service.findOne({ businessId: ctx.businessId, name: DIALYSIS_SERVICE, isActive: true }).lean();
  if (!service) throw new ApiError(400, `Add a service named "${DIALYSIS_SERVICE}" with its price (Doctors → Services) first.`);

  const prev = await DialysisSession.findOne({ businessId: ctx.businessId, patientId: s.patientId, status: 'done' }).sort({ date: -1, doneAt: -1 }).lean();
  const same = !input.newDialyzer && prev?.dialyzerId === input.dialyzerId;
  const maxReuse = ctx.business.settings?.dialyzerMaxReuse ?? 6;
  const reuse = nextDialyzerUse(prev?.dialyzerUse, same, maxReuse);
  if (reuse.mustChange) throw new ApiError(400, `Dialyzer ${input.dialyzerId} has been used ${prev?.dialyzerUse} times (limit ${maxReuse}). Use a new dialyzer.`);

  const schedule = s.scheduleId ? await DialysisSchedule.findById(s.scheduleId).lean() : null;
  const token = await createToken(
    ctx,
    createTokenSchema.parse({
      patientId: String(s.patientId),
      type: 'test_only',
      services: [{ serviceId: String(service._id) }],
      payer: { type: schedule?.payer?.type ?? 'cash', cnic: schedule?.payer?.cnic },
      reason: 'Dialysis',
      payment: input.payment,
    }),
  );
  s.set({
    status: 'done',
    preWeight: input.preWeight,
    postWeight: input.postWeight,
    preBp: input.preBp,
    postBp: input.postBp,
    ufVolumeMl: input.ufVolumeMl,
    dialyzerId: input.dialyzerId,
    dialyzerUse: reuse.use,
    kit: input.kit,
    notes: input.notes,
    tokenId: token._id,
    tokenLabel: `Token #${padToken(token.tokenNumber)}`,
    doneByName: ctx.user.name,
    doneAt: new Date(),
  });
  await s.save();
  await writeAudit(ctx, { action: 'dialysis.done', entity: 'DialysisSession', entityId: String(s._id), entityLabel: `${s.patientName} · ${s.date} · ${s.chairName}`, newValue: { dialyzer: input.dialyzerId, use: reuse.use, token: s.tokenLabel } });
  return s;
}

export const skipSchema = z.object({ status: z.enum(['missed', 'cancelled']), reason: z.string().trim().min(3).max(200) });

export async function skipSession(ctx: ApiContext, id: string, input: z.infer<typeof skipSchema>) {
  const s = await DialysisSession.findOne({ _id: id, businessId: ctx.businessId, branchId: ctx.branchId });
  if (!s) throw new ApiError(404, 'Session not found.');
  if (s.status !== 'scheduled') throw new ApiError(400, `Session already ${s.status}.`);
  s.status = input.status;
  s.reason = input.reason;
  s.doneByName = ctx.user.name;
  await s.save();
  return s;
}

/** One patient's dialysis history (weights, BP, dialyzer use). */
export async function patientDialysis(ctx: ApiContext, patientId: string) {
  return DialysisSession.find({ businessId: ctx.businessId, patientId, status: { $ne: 'scheduled' } }).sort({ date: -1 }).limit(60).lean();
}
