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
import { Doctor } from '@/models/Doctor';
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

/** Book on an admission (IPD / ER) or an OPD token (Minor OT, Derm, day case). */
export async function bookProcedure(ctx: ApiContext, source: { admissionId?: string; tokenId?: string }, input: z.infer<typeof bookSchema>) {
  let base: Partial<ProcedureDoc>;
  if (source.admissionId) {
    const adm = await loadAdmission(ctx, source.admissionId);
    assertOpen(adm);
    base = { admissionId: adm._id, admissionLabel: admissionLabel(adm), patientId: adm.patientId, patientName: adm.patientSnapshot.name };
  } else if (source.tokenId) {
    const t = await loadToken(ctx, source.tokenId);
    if (t.status === 'cancelled') throw new ApiError(400, 'This token is cancelled.');
    base = { tokenId: t._id, admissionLabel: `Token #${padToken(t.tokenNumber)} · ${t.date}`, patientId: t.patientId, patientName: t.patientSnapshot.name };
  } else throw new ApiError(400, 'Book against an admission or a token.');

  const [room, surgeon] = await Promise.all([
    OtRoom.findOne({ _id: input.roomId, businessId: ctx.businessId, branchId: ctx.branchId, isActive: true }).lean(),
    Doctor.findOne({ _id: input.surgeonId, businessId: ctx.businessId }).lean(),
  ]);
  if (!room) throw new ApiError(404, 'Room not found.');
  if (!surgeon) throw new ApiError(404, 'Surgeon / doctor not found.');
  // Same room, overlapping time → refuse.
  const start = input.scheduledAt.getTime();
  const end = start + input.durationMin * 60_000;
  const clash = (
    await Procedure.find({ businessId: ctx.businessId, roomId: room._id, status: 'booked', scheduledAt: { $lt: new Date(end), $gt: new Date(start - 24 * 3600_000) } }).lean()
  ).find((p) => +p.scheduledAt < end && +p.scheduledAt + p.durationMin * 60_000 > start);
  if (clash) throw new ApiError(409, `${room.name} is booked then for ${clash.patientName} (${clash.name}).`);

  // Team names from the doctor list when a doctor is picked.
  const teamDocs = await Doctor.find({ _id: { $in: input.team.map((t) => t.doctorId).filter(Boolean) as string[] }, businessId: ctx.businessId }).select('name').lean();
  const team = input.team.map((t) => ({ role: t.role, doctorId: t.doctorId, name: (t.doctorId ? teamDocs.find((d) => String(d._id) === t.doctorId)?.name : undefined) ?? t.name, fee: rs(t.fee) }));
  if (team.some((t) => !t.name)) throw new ApiError(400, 'Each team member needs a doctor or a name.');

  const proc = await Procedure.create({
    businessId: ctx.businessId,
    branchId: ctx.branchId,
    unit: room.unit,
    roomId: room._id,
    roomName: room.name,
    ...base,
    surgeonId: surgeon._id,
    surgeonName: surgeon.name,
    team,
    anaesthesia: input.anaesthesia,
    name: input.name,
    scheduledAt: input.scheduledAt,
    durationMin: input.durationMin,
    charge: rs(input.charge),
    notes: input.notes,
    createdBy: ctx.user.id,
  } as never);
  await writeAudit(ctx, { action: 'ot.book', entity: 'Procedure', entityId: String(proc._id), entityLabel: `${input.name} · ${base.patientName} · ${room.name}` });
  return proc;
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
    if (p.status !== 'booked') throw new ApiError(400, `Already ${p.status}.`);
    if (input.status === 'cancelled') {
      p.status = 'cancelled';
      p.cancelReason = input.reason;
      await p.save({ session });
      return p;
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
    scheduledAt: { $gte: new Date(`${from}T00:00:00+05:00`), $lte: new Date(`${to}T23:59:59.999+05:00`) },
  })
    .sort({ scheduledAt: 1 })
    .lean();
}
