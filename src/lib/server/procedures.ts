import 'server-only';
import mongoose, { type ClientSession } from 'mongoose';
import { z } from 'zod';
import { ApiError, type ApiContext } from './api';
import { writeAudit } from './audit';
import { syncTokenEarnings } from './commission';
import { admissionLabel, assertOpen, loadAdmission } from './ipd';
import { loadToken } from './opd';
import { syncTokenClaim } from './payers';
import { coPayOf } from '@/lib/payers';
import { withTransaction } from './tx';
import { rs } from '@/lib/money';
import { padToken } from '@/lib/opd';
import { procedureLines, type ProcedureLine } from '@/lib/procedures';
import { pkDate } from '@/lib/tz';
import { Admission } from '@/models/Admission';
import { Doctor } from '@/models/Doctor';
import { Patient } from '@/models/Patient';
import { Token } from '@/models/Token';
import { currentDoctorId } from './prescriptions';
import { OtRoom, Procedure, type ProcedureDoc } from '@/models/Procedure';

/**
 * Procedures (handover phase 8, F4): OT with its team, anaesthesia, operative
 * note and implants; Minor OT / Derm / Cath Lab the same way, billed either to
 * an admission or straight onto an OPD token.
 */

const oid = z.string().refine((v) => mongoose.isValidObjectId(v), 'invalid id');
const money = z.coerce.number().min(0).max(100_000_000);
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

export const TEAM_ROLES = ['anaesthetist', 'assistant', 'scrub_nurse', 'technician', 'other'] as const;
export const ANAESTHESIA = ['general', 'spinal', 'epidural', 'local', 'sedation', 'none'] as const;

const teamSchema = z
  .array(z.object({ role: z.enum(TEAM_ROLES), doctorId: oid.optional(), name: z.string().trim().max(80).optional(), fee: money.default(0) }))
  .max(8)
  .default([]);

export const bookSchema = z.object({
  roomId: oid,
  surgeonId: oid,
  name: z.string().trim().min(2).max(120),
  scheduledAt: z.coerce.date(),
  durationMin: z.coerce.number().int().min(10).max(1440).default(60),
  charge: money,
  notes: text(500),
  anaesthesia: z.enum(ANAESTHESIA).optional(),
  team: teamSchema,
});

/** Where the bill goes: an admission, an OPD token, or nothing yet (booked before admission). */
export type BookTarget = { admissionId?: string; tokenId?: string; patientId?: string };
export const AWAITING_ADMISSION = 'Awaiting admission';
export const targetSchema = z.object({ admissionId: oid.optional(), tokenId: oid.optional(), patientId: oid.optional() });

async function resolveTarget(ctx: ApiContext, source: BookTarget): Promise<Partial<ProcedureDoc> & { patientId: mongoose.Types.ObjectId }> {
  if (source.admissionId) {
    const adm = await loadAdmission(ctx, source.admissionId);
    assertOpen(adm);
    return { admissionId: adm._id, tokenId: undefined, admissionLabel: admissionLabel(adm), patientId: adm.patientId, patientName: adm.patientSnapshot.name };
  }
  if (source.tokenId) {
    const t = await loadToken(ctx, source.tokenId);
    if (t.status === 'cancelled') throw new ApiError(400, 'This token is cancelled.');
    return { tokenId: t._id, admissionId: undefined, admissionLabel: `Token #${padToken(t.tokenNumber)} · ${t.date}`, patientId: t.patientId, patientName: t.patientSnapshot.name };
  }
  if (source.patientId) {
    const pt = await Patient.findOne({ _id: source.patientId, businessId: ctx.businessId, isDeleted: false }).select('name').lean();
    if (!pt) throw new ApiError(404, 'Patient not found.');
    return { admissionId: undefined, tokenId: undefined, admissionLabel: AWAITING_ADMISSION, patientId: pt._id, patientName: pt.name };
  }
  throw new ApiError(400, 'Pick the patient: an admission, an OPD token, or book before admission.');
}

/** Booked cases that overlap [start, end) and match the filter (room or surgeon), skipping one id. */
async function findClash(ctx: ApiContext, filter: Record<string, unknown>, start: number, end: number, skipId?: mongoose.Types.ObjectId) {
  const rows = await Procedure.find({
    businessId: ctx.businessId,
    ...filter,
    status: 'booked',
    ...(skipId ? { _id: { $ne: skipId } } : {}),
    scheduledAt: { $lt: new Date(end), $gt: new Date(start - 24 * 3600_000) },
  }).lean();
  return rows.find((p) => +p.scheduledAt < end && +p.scheduledAt + p.durationMin * 60_000 > start);
}

/** Room free and surgeon free for this slot, or a 409 naming the clash. */
async function assertSlotFree(ctx: ApiContext, room: { _id: mongoose.Types.ObjectId; name: string }, surgeon: { _id: mongoose.Types.ObjectId; name: string }, at: Date, durationMin: number, skipId?: mongoose.Types.ObjectId) {
  const start = at.getTime();
  const end = start + durationMin * 60_000;
  const roomClash = await findClash(ctx, { roomId: room._id }, start, end, skipId);
  if (roomClash) throw new ApiError(409, `${room.name} is booked then for ${roomClash.patientName} (${roomClash.name}).`);
  const docClash = await findClash(ctx, { surgeonId: surgeon._id }, start, end, skipId);
  if (docClash) throw new ApiError(409, `${surgeon.name} is already operating then: ${docClash.patientName} (${docClash.name}) in ${docClash.roomName}.`);
}

async function slotDetails(ctx: ApiContext, input: z.infer<typeof bookSchema>, skipId?: mongoose.Types.ObjectId) {
  const [room, surgeon] = await Promise.all([
    OtRoom.findOne({ _id: input.roomId, businessId: ctx.businessId, branchId: ctx.branchId, isActive: true }).lean(),
    Doctor.findOne({ _id: input.surgeonId, businessId: ctx.businessId }).lean(),
  ]);
  if (!room) throw new ApiError(404, 'Room not found.');
  if (!surgeon) throw new ApiError(404, 'Surgeon / doctor not found.');
  await assertSlotFree(ctx, room, surgeon, input.scheduledAt, input.durationMin, skipId);

  // Team names from the doctor list when a doctor is picked.
  const teamDocs = await Doctor.find({ _id: { $in: input.team.map((t) => t.doctorId).filter(Boolean) as string[] }, businessId: ctx.businessId }).select('name').lean();
  const team = input.team.map((t) => ({ role: t.role, doctorId: t.doctorId, name: (t.doctorId ? teamDocs.find((d) => String(d._id) === t.doctorId)?.name : undefined) ?? t.name, fee: rs(t.fee) }));
  if (team.some((t) => !t.name)) throw new ApiError(400, 'Each team member needs a doctor or a name.');
  return {
    unit: room.unit,
    roomId: room._id,
    roomName: room.name,
    surgeonId: surgeon._id,
    surgeonName: surgeon.name,
    team,
    anaesthesia: input.anaesthesia,
    name: input.name,
    scheduledAt: input.scheduledAt,
    durationMin: input.durationMin,
    charge: rs(input.charge),
  };
}

/**
 * Book on an admission (IPD / ER), an OPD token (Minor OT, Derm, day case), or
 * just the patient (booked before admission: it links itself when they are admitted).
 */
export async function bookProcedure(ctx: ApiContext, source: BookTarget, input: z.infer<typeof bookSchema>) {
  const base = await resolveTarget(ctx, source);
  const slot = await slotDetails(ctx, input);
  const proc = await Procedure.create({
    businessId: ctx.businessId,
    branchId: ctx.branchId,
    ...base,
    ...slot,
    notes: input.notes,
    createdBy: ctx.user.id,
  } as never);
  await writeAudit(ctx, { action: 'ot.book', entity: 'Procedure', entityId: String(proc._id), entityLabel: `${input.name} · ${base.patientName} · ${slot.roomName}` });
  return proc;
}

/* ── Doctor panel: advise surgery → OT schedules it ───────────────────── */

export const OT_UNITS = ['ot', 'minor_ot', 'cath_lab', 'derm'] as const;
export const requestSchema = z.object({
  tokenId: oid,
  unit: z.enum(OT_UNITS).default('ot'),
  name: z.string().trim().min(2).max(120),
  urgency: z.enum(['elective', 'urgent', 'emergency']).default('elective'),
  preferredDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .or(z.literal('').transform(() => undefined)),
  stay: z.enum(['day_case', 'admission']).default('admission'),
  estimate: money.optional(),
  notes: text(500),
});

/** The consulting doctor advises an operation; it waits in OT → Requests. */
export async function requestProcedure(ctx: ApiContext, input: z.infer<typeof requestSchema>) {
  const t = await loadToken(ctx, input.tokenId);
  if (t.status === 'cancelled') throw new ApiError(400, 'This token is cancelled.');
  if (!t.doctorId) throw new ApiError(400, 'This token has no doctor.');
  const me = await currentDoctorId(ctx, String(t.doctorId));
  if (ctx.user.role === 'doctor' && me && !me.equals(t.doctorId)) throw new ApiError(403, 'This patient is in another doctor’s queue.');
  const doctor = await Doctor.findOne({ _id: t.doctorId, businessId: ctx.businessId }).select('name').lean();
  if (!doctor) throw new ApiError(404, 'Doctor not found.');
  const proc = await Procedure.create({
    businessId: ctx.businessId,
    branchId: ctx.branchId,
    unit: input.unit,
    patientId: t.patientId,
    patientName: t.patientSnapshot.name,
    admissionLabel: `Advised on token #${padToken(t.tokenNumber)} · ${t.date}`,
    surgeonId: doctor._id,
    surgeonName: doctor.name,
    name: input.name,
    status: 'requested',
    charge: rs(input.estimate ?? 0),
    durationMin: 60,
    request: {
      sourceTokenId: t._id,
      doctorId: doctor._id,
      doctorName: doctor.name,
      urgency: input.urgency,
      preferredDate: input.preferredDate,
      stay: input.stay,
      estimate: input.estimate !== undefined ? rs(input.estimate) : undefined,
      notes: input.notes,
      at: new Date(),
    },
    createdBy: ctx.user.id,
  } as never);
  await writeAudit(ctx, { action: 'ot.request', entity: 'Procedure', entityId: String(proc._id), entityLabel: `${input.name} · ${t.patientSnapshot.name} · ${doctor.name}` });
  return proc;
}

/** The doctor takes back a request OT has not scheduled yet. */
export async function withdrawRequest(ctx: ApiContext, id: string) {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid request.');
  const p = await Procedure.findOne({ _id: id, businessId: ctx.businessId, branchId: ctx.branchId });
  if (!p) throw new ApiError(404, 'Request not found.');
  if (p.status !== 'requested') throw new ApiError(400, 'OT has already scheduled this. Ask OT to cancel it.');
  const me = await currentDoctorId(ctx, null);
  if (ctx.user.role === 'doctor' && me && p.request?.doctorId && !me.equals(p.request.doctorId)) throw new ApiError(403, 'Not your request.');
  p.status = 'cancelled';
  p.cancelReason = 'Withdrawn by doctor';
  await p.save();
  await writeAudit(ctx, { action: 'ot.cancelled', entity: 'Procedure', entityId: String(p._id), entityLabel: `${p.name} · ${p.patientName}`, reason: 'Withdrawn by doctor' });
  return p;
}

const URGENCY_RANK: Record<string, number> = { emergency: 0, urgent: 1, elective: 2 };

/** OT → Requests: advised and not yet scheduled, most urgent first, then preferred date. */
export async function procedureRequests(ctx: ApiContext) {
  const rows = await Procedure.find({ businessId: ctx.businessId, branchId: ctx.branchId, status: 'requested' }).sort({ createdAt: 1 }).limit(300).lean();
  return rows.sort(
    (a, b) =>
      (URGENCY_RANK[a.request?.urgency ?? 'elective'] ?? 2) - (URGENCY_RANK[b.request?.urgency ?? 'elective'] ?? 2) ||
      (a.request?.preferredDate ?? '9999').localeCompare(b.request?.preferredDate ?? '9999'),
  );
}

/** Schedule a request: room, time, team; bill to an admission, a token, or nothing yet (admit later). */
export async function scheduleRequest(ctx: ApiContext, id: string, target: Omit<BookTarget, 'patientId'>, input: z.infer<typeof bookSchema>) {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid request.');
  const p = await Procedure.findOne({ _id: id, businessId: ctx.businessId, branchId: ctx.branchId });
  if (!p) throw new ApiError(404, 'Request not found.');
  if (p.status !== 'requested') throw new ApiError(400, `Already ${p.status}.`);
  const base = await resolveTarget(ctx, { ...target, patientId: String(p.patientId) });
  if (!base.patientId.equals(p.patientId)) throw new ApiError(400, 'That admission / token is for another patient.');
  const slot = await slotDetails(ctx, input, p._id);
  p.set({ ...base, ...slot, notes: input.notes ?? p.notes, status: 'booked' });
  await p.save();
  await writeAudit(ctx, { action: 'ot.book', entity: 'Procedure', entityId: String(p._id), entityLabel: `${p.name} · ${p.patientName} · ${slot.roomName} (from request)` });
  return p;
}

export const rescheduleSchema = z.object({
  scheduledAt: z.coerce.date(),
  durationMin: z.coerce.number().int().min(10).max(1440).optional(),
  roomId: oid.optional(),
  reason: z.string().trim().min(3).max(200),
});

/** Move a booked case to another time / room; keeps a history of moves. */
export async function rescheduleProcedure(ctx: ApiContext, id: string, input: z.infer<typeof rescheduleSchema>) {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid booking.');
  const p = await Procedure.findOne({ _id: id, businessId: ctx.businessId, branchId: ctx.branchId });
  if (!p) throw new ApiError(404, 'Booking not found.');
  if (p.status !== 'booked') throw new ApiError(400, `Already ${p.status}.`);
  const room = await OtRoom.findOne({ _id: input.roomId ?? p.roomId, businessId: ctx.businessId, branchId: ctx.branchId, isActive: true }).lean();
  if (!room) throw new ApiError(404, 'Room not found.');
  const duration = input.durationMin ?? p.durationMin;
  await assertSlotFree(ctx, room, { _id: p.surgeonId, name: p.surgeonName ?? 'The surgeon' }, input.scheduledAt, duration, p._id);
  const from = p.scheduledAt;
  p.reschedules.push({ from, to: input.scheduledAt, roomName: room.name, reason: input.reason, byName: ctx.user.name, at: new Date() });
  p.set({ scheduledAt: input.scheduledAt, durationMin: duration, roomId: room._id, roomName: room.name, unit: room.unit });
  await p.save();
  await writeAudit(ctx, { action: 'ot.reschedule', entity: 'Procedure', entityId: String(p._id), entityLabel: `${p.name} · ${p.patientName}`, reason: input.reason, oldValue: { at: from }, newValue: { at: input.scheduledAt, room: room.name } });
  return p;
}

/** The patient, plus what a booking can bill to: the open admission and recent OPD tokens. */
export async function patientBillTargets(ctx: ApiContext, patientId: string) {
  if (!mongoose.isValidObjectId(patientId)) throw new ApiError(400, 'Invalid patient.');
  const since = pkDate(new Date(Date.now() - 30 * 86400_000));
  const [patient, adm, tokens] = await Promise.all([
    Patient.findOne({ _id: patientId, businessId: ctx.businessId, isDeleted: false }).lean(),
    Admission.findOne({ businessId: ctx.businessId, patientId, status: 'admitted' }).lean(),
    Token.find({ businessId: ctx.businessId, branchId: ctx.branchId, patientId, status: { $ne: 'cancelled' }, date: { $gte: since } })
      .sort({ date: -1, tokenNumber: -1 })
      .limit(10)
      .select('tokenNumber date doctorId')
      .lean(),
  ]);
  const docs = await Doctor.find({ _id: { $in: tokens.flatMap((t) => (t.doctorId ? [t.doctorId] : [])) } }).select('name').lean();
  if (!patient) throw new ApiError(404, 'Patient not found.');
  return {
    patient,
    admission: adm ? { _id: String(adm._id), label: admissionLabel(adm) } : null,
    tokens: tokens.map((t) => ({ _id: String(t._id), label: `Token #${padToken(t.tokenNumber)} · ${t.date}${t.doctorId ? ` · ${docs.find((d) => d._id.equals(t.doctorId!))?.name ?? ''}` : ''}` })),
  };
}

export const statusSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('completed'),
    notes: text(1000),
    startedAt: z.coerce.date().optional(),
    endedAt: z.coerce.date().optional(),
    anaesthesia: z.enum(ANAESTHESIA).optional(),
    operative: z
      .object({ findings: text(2000), procedureDone: text(2000), complications: text(1000), bloodLoss: text(60), postOpPlan: text(1000) })
      .optional(),
    implants: z
      .array(z.object({ name: z.string().trim().min(1).max(120), serial: text(60), lot: text(60), quantity: z.coerce.number().int().min(1).max(100).default(1), price: money.default(0) }))
      .max(30)
      .default([]),
  }),
  z.object({ status: z.literal('cancelled'), reason: z.string().trim().min(3).max(200) }),
]);

function pushLines(target: { charges: unknown[] }, lines: ProcedureLine[], extra: Record<string, unknown>) {
  for (const l of lines) target.charges.push({ _id: new mongoose.Types.ObjectId(), ...l, discount: 0, refunds: [], addedAt: new Date(), ...extra } as never);
}

/**
 * Completed → the surgeon's charge, each paid team member and each implant
 * become bill lines (team lines carry the doctor, so each earns per their OT
 * commission rule). Cancelled → nothing billed.
 */
export async function setProcedureStatus(ctx: ApiContext, id: string, input: z.infer<typeof statusSchema>) {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid booking.');
  const proc = await withTransaction(async (session?: ClientSession) => {
    const p = await Procedure.findOne({ _id: id, businessId: ctx.businessId, branchId: ctx.branchId }).session(session ?? null);
    if (!p) throw new ApiError(404, 'Booking not found.');
    if (input.status === 'cancelled') {
      if (p.status !== 'booked' && p.status !== 'requested') throw new ApiError(400, `Already ${p.status}.`);
      p.status = 'cancelled';
      p.cancelReason = input.reason;
      await p.save({ session });
      return p;
    }
    if (p.status !== 'booked') throw new ApiError(400, p.status === 'requested' ? 'Schedule this request first.' : `Already ${p.status}.`);
    // Booked before admission: bill to the patient's admission now, or refuse.
    if (!p.admissionId && !p.tokenId) {
      const adm = await Admission.findOne({ businessId: ctx.businessId, patientId: p.patientId, status: 'admitted' }).session(session ?? null).select('_id kind admissionNumber erNumber').lean();
      if (!adm) throw new ApiError(400, 'This case was booked before admission. Admit the patient first, then mark it completed.');
      p.admissionId = adm._id;
      p.admissionLabel = admissionLabel(adm);
    }
    if (input.endedAt && input.startedAt && input.endedAt < input.startedAt) throw new ApiError(400, 'End time is before start time.');
    p.startedAt = input.startedAt ?? p.scheduledAt;
    p.endedAt = input.endedAt ?? new Date();
    if (input.anaesthesia) p.anaesthesia = input.anaesthesia;
    if (input.operative) p.operative = input.operative;
    p.implants = input.implants as never;
    if (input.notes) p.notes = input.notes;
    const lines = procedureLines({ name: p.name, unit: p.unit, surgeonId: String(p.surgeonId), charge: p.charge, team: p.team.map((t) => ({ role: t.role, doctorId: t.doctorId ? String(t.doctorId) : undefined, name: t.name, fee: t.fee })), implants: input.implants }, p.admissionId ? 'admission' : 'token');
    const withIds = lines.map((l) => ({ ...l, doctorId: l.doctorId ? new mongoose.Types.ObjectId(l.doctorId) : undefined, procedureId: p._id }));
    if (p.admissionId) {
      const adm = await loadAdmission(ctx, String(p.admissionId), session ?? undefined);
      assertOpen(adm);
      pushLines(adm, withIds as never, { payerShare: adm.payer?.type === 'govt_card' ? 'scheme' : 'patient', addedBy: ctx.user.id, addedByName: ctx.user.name });
      await adm.save({ session });
      p.chargeLineId = (adm.charges.at(-lines.length) as unknown as { _id: mongoose.Types.ObjectId })._id;
    } else {
      const t = await loadToken(ctx, String(p.tokenId), session ?? undefined);
      if (t.status === 'cancelled') throw new ApiError(400, 'The token is cancelled.');
      const panelPct = t.payer.type === 'panel' ? (t.payer.coPayPercent ?? 0) : null;
      pushLines(
        t,
        withIds.map((l) => ({ ...l, ...(panelPct !== null ? { coPay: coPayOf(l.price, panelPct) } : {}) })) as never,
        { payerShare: t.payer.type === 'govt_card' || t.payer.type === 'panel' ? 'scheme' : 'patient', addedBy: ctx.user.id },
      );
      await t.save({ session });
      await syncTokenEarnings(ctx, t, session);
      await syncTokenClaim(ctx, t, session);
      p.chargeLineId = (t.charges.at(-lines.length) as unknown as { _id: mongoose.Types.ObjectId })._id;
    }
    p.status = 'completed';
    p.completedByName = ctx.user.name;
    await p.save({ session });
    return p;
  });
  await writeAudit(ctx, {
    action: `ot.${proc.status}`,
    entity: 'Procedure',
    entityId: String(proc._id),
    entityLabel: `${proc.name} · ${proc.patientName}`,
    reason: input.status === 'cancelled' ? input.reason : undefined,
    newValue: input.status === 'completed' ? { charge: proc.charge, team: proc.team.length, implants: proc.implants.length } : undefined,
  });
  return proc;
}

/** Calendar / list: bookings of a period, optionally one unit (ot, minor_ot, cath_lab, derm). */
export async function procedureSchedule(ctx: ApiContext, from: string, to: string, unit?: string | null) {
  return Procedure.find({
    businessId: ctx.businessId,
    branchId: ctx.branchId,
    ...(unit ? { unit } : {}),
    status: { $ne: 'requested' },
    scheduledAt: { $gte: new Date(`${from}T00:00:00+05:00`), $lte: new Date(`${to}T23:59:59.999+05:00`) },
  })
    .sort({ scheduledAt: 1 })
    .lean();
}
