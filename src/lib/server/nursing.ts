import 'server-only';
import mongoose from 'mongoose';
import { z } from 'zod';
import { ApiError, type ApiContext } from './api';
import { requireAnyModule, HOSPITAL_MODULES } from './anyModule';
import { writeAudit } from './audit';
import { addIpdCharge, admissionLabel, assertOpen, loadAdmission } from './ipd';
import { urduFor } from '@/lib/rx';
import { FREQUENCIES, GIVE_STATUSES, ioBalance, pktAt, slotsForDay } from '@/lib/nursing';
import { pkDate } from '@/lib/tz';
import { Admission } from '@/models/Admission';
import { Doctor } from '@/models/Doctor';
import { Indent, MedicationOrder, NursingRecord, type MedicationOrderDoc, type NursingRecordDoc } from '@/models/Nursing';
import { Service } from '@/models/Service';

/** Nursing station (handover phase 7). */

const oid = z.string().refine((v) => mongoose.isValidObjectId(v), 'invalid id');
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));
const when = z.coerce.date().optional();

function nursingAccess(ctx: ApiContext) {
  requireAnyModule(ctx, ...HOSPITAL_MODULES);
}

/* ── Chart: I/O, rounds, notes ───────────────────────────── */

export const recordSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('io'), direction: z.enum(['intake', 'output']), route: z.string().trim().min(1).max(40), amountMl: z.coerce.number().int().min(1).max(20000), at: when, text: text(200) }),
  z.object({ type: z.literal('round'), doctorId: oid, text: z.string().trim().min(2).max(3000), at: when }),
  z.object({ type: z.literal('note'), text: z.string().trim().min(2).max(3000), shift: z.enum(['morning', 'evening', 'night']).optional(), at: when }),
]);

export async function addRecord(ctx: ApiContext, admissionId: string, input: z.infer<typeof recordSchema>) {
  nursingAccess(ctx);
  const adm = await loadAdmission(ctx, admissionId);
  assertOpen(adm);
  if (input.at && input.at.getTime() > Date.now() + 5 * 60000) throw new ApiError(400, 'Time cannot be in the future.');
  let doctorName: string | undefined;
  if (input.type === 'round') {
    const d = await Doctor.findOne({ _id: input.doctorId, businessId: ctx.businessId }).select('name').lean();
    if (!d) throw new ApiError(404, 'Doctor not found.');
    doctorName = d.name;
  }
  const doc = await NursingRecord.create({
    businessId: ctx.businessId,
    branchId: ctx.branchId,
    admissionId: adm._id,
    ...input,
    at: input.at ?? new Date(),
    doctorName,
    byId: ctx.user.id,
    byName: ctx.user.name,
  } as unknown as NursingRecordDoc);
  return doc;
}

/** Everything the nursing tabs show for one admission. */
export async function nursingFor(ctx: ApiContext, admissionId: string) {
  nursingAccess(ctx);
  const adm = await loadAdmission(ctx, admissionId);
  const today = pkDate();
  const [records, meds, indents] = await Promise.all([
    NursingRecord.find({ admissionId: adm._id }).sort({ at: -1 }).limit(500).lean(),
    MedicationOrder.find({ admissionId: adm._id }).sort({ status: 1, startAt: -1 }).lean(),
    Indent.find({ admissionId: adm._id }).sort({ createdAt: -1 }).lean(),
  ]);
  const now = new Date();
  const ioToday = records.filter((r) => r.type === 'io' && pkDate(r.at) === today) as { direction: 'intake' | 'output'; amountMl: number }[];
  return {
    records,
    io: { today: ioBalance(ioToday), date: today },
    medications: meds.map((m) => ({ ...m, today: m.status === 'active' ? slotsForDay(m, today, now) : [] })),
    indents,
    dischargeMedicines: adm.dischargeMedicines ?? [],
    wardMedsCheck: adm.wardMedsCheck,
  };
}

/* ── Medication administration record (MAR) ──────────────── */

export const medOrderSchema = z.object({
  drug: z.string().trim().min(2).max(120),
  dose: z.string().trim().min(1).max(60),
  route: z.string().trim().min(1).max(30),
  frequency: z.enum(FREQUENCIES),
  startAt: when,
  note: text(300),
});

export async function orderMedication(ctx: ApiContext, admissionId: string, input: z.infer<typeof medOrderSchema>) {
  nursingAccess(ctx);
  const adm = await loadAdmission(ctx, admissionId);
  assertOpen(adm);
  const doc = await MedicationOrder.create({
    businessId: ctx.businessId,
    branchId: ctx.branchId,
    admissionId: adm._id,
    ...input,
    startAt: input.startAt ?? new Date(),
    orderedById: ctx.user.id,
    orderedByName: ctx.user.name,
  } as unknown as MedicationOrderDoc);
  await writeAudit(ctx, { action: 'mar.order', entity: 'MedicationOrder', entityId: String(doc._id), entityLabel: `${admissionLabel(adm)} · ${input.drug} ${input.dose} ${input.frequency}` });
  return doc;
}

async function loadMed(ctx: ApiContext, id: string) {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid medicine order.');
  const m = await MedicationOrder.findOne({ _id: id, businessId: ctx.businessId, branchId: ctx.branchId });
  if (!m) throw new ApiError(404, 'Medicine order not found.');
  const adm = await Admission.findById(m.admissionId).select('status').lean();
  if (adm?.status !== 'admitted') throw new ApiError(400, 'This patient is discharged.');
  return m;
}

export const giveSchema = z.object({ status: z.enum(GIVE_STATUSES), slotAt: z.coerce.date().optional(), note: text(200) });

/** Record a dose: given / held / refused / missed (held, refused, missed need a note). */
export async function giveDose(ctx: ApiContext, id: string, input: z.infer<typeof giveSchema>) {
  nursingAccess(ctx);
  const m = await loadMed(ctx, id);
  if (m.status !== 'active') throw new ApiError(400, 'This medicine is stopped.');
  if (input.status !== 'given' && !input.note) throw new ApiError(400, 'Write why the dose was not given.');
  if (input.slotAt) {
    // Must be one of today's or yesterday's scheduled doses, and not already recorded.
    const days = [pkDate(new Date(Date.now() - 86400000)), pkDate()];
    const valid = days.flatMap((d) => slotsForDay(m, d)).some((s) => s.at.getTime() === input.slotAt!.getTime());
    if (!valid) throw new ApiError(400, 'That dose time is not on this medicine’s schedule.');
    if (m.administrations.some((a) => a.slotAt && a.slotAt.getTime() === input.slotAt!.getTime())) throw new ApiError(409, 'This dose is already recorded.');
  } else if (!['STAT', 'SOS'].includes(m.frequency)) {
    throw new ApiError(400, 'Pick the dose time.');
  }
  if (m.frequency === 'STAT' && m.administrations.some((a) => a.status === 'given')) throw new ApiError(400, 'A STAT dose is given only once.');
  m.administrations.push({ at: new Date(), slotAt: input.slotAt, status: input.status, note: input.note, byId: ctx.user.id, byName: ctx.user.name } as never);
  await m.save();
  return m;
}

export async function stopMedication(ctx: ApiContext, id: string) {
  nursingAccess(ctx);
  const m = await loadMed(ctx, id);
  if (m.status === 'stopped') throw new ApiError(400, 'Already stopped.');
  m.status = 'stopped';
  m.stopAt = new Date();
  m.stoppedByName = ctx.user.name;
  await m.save();
  await writeAudit(ctx, { action: 'mar.stop', entity: 'MedicationOrder', entityId: String(m._id), entityLabel: `${m.drug} ${m.dose}` });
  return m;
}

/* ── Indents (lab / X-ray / pharmacy) ────────────────────── */

export const indentSchema = z.object({
  kind: z.enum(['lab', 'radiology', 'pharmacy']),
  items: z
    .array(z.object({ name: z.string().trim().min(1).max(120), quantity: z.coerce.number().int().min(1).max(10000).optional(), serviceId: oid.optional() }))
    .min(1)
    .max(40),
  urgent: z.boolean().default(false),
  note: text(300),
});

export async function createIndent(ctx: ApiContext, admissionId: string, input: z.infer<typeof indentSchema>) {
  nursingAccess(ctx);
  const adm = await loadAdmission(ctx, admissionId);
  assertOpen(adm);
  if (input.kind !== 'pharmacy') {
    const ids = input.items.map((i) => i.serviceId).filter(Boolean);
    if (ids.length !== input.items.length) throw new ApiError(400, 'Pick each test from the list.');
    const n = await Service.countDocuments({ _id: { $in: ids as string[] }, businessId: ctx.businessId, isActive: true });
    if (n !== new Set(ids.map(String)).size) throw new ApiError(404, 'A test was not found.');
  }
  const stay = adm.stays.at(-1);
  const doc = await Indent.create({
    businessId: ctx.businessId,
    branchId: ctx.branchId,
    admissionId: adm._id,
    admissionLabel: admissionLabel(adm),
    patientName: adm.patientSnapshot.name,
    bed: stay ? `${stay.wardName} · ${stay.bedName}` : undefined,
    ...input,
    requestedByName: ctx.user.name,
  });
  await writeAudit(ctx, { action: 'indent.create', entity: 'Indent', entityId: String(doc._id), entityLabel: `${doc.admissionLabel} · ${input.kind} · ${input.items.map((i) => i.name).join(', ')}` });
  return doc;
}

export async function listIndents(ctx: ApiContext, q: { status?: string | null; kind?: string | null }) {
  const filter: Record<string, unknown> = { businessId: ctx.businessId, branchId: ctx.branchId, status: q.status || 'requested' };
  if (q.kind) filter.kind = { $in: q.kind.split(',') };
  return Indent.find(filter).sort({ urgent: -1, createdAt: 1 }).limit(300).lean();
}

export const indentActionSchema = z.object({ action: z.enum(['fulfil', 'cancel']), reference: text(40), reason: text(200) });

/**
 * Fulfil: lab / X-ray indents add the tests to the admission bill (which sends
 * them to the lab queue); a pharmacy indent is closed with the ward-sale invoice
 * that supplied it. Cancel needs a reason.
 */
export async function actOnIndent(ctx: ApiContext, id: string, input: z.infer<typeof indentActionSchema>) {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid indent.');
  const ind = await Indent.findOne({ _id: id, businessId: ctx.businessId, branchId: ctx.branchId });
  if (!ind) throw new ApiError(404, 'Indent not found.');
  if (ind.status !== 'requested') throw new ApiError(400, `Already ${ind.status}.`);
  if (ind.kind === 'pharmacy') requireAnyModule(ctx, 'pharmacy', 'admissions');
  else requireAnyModule(ctx, 'lab', 'admissions');
  if (input.action === 'cancel') {
    if (!input.reason) throw new ApiError(400, 'Write why the indent is cancelled.');
    ind.status = 'cancelled';
    ind.cancelReason = input.reason;
  } else {
    if (ind.kind === 'pharmacy') {
      if (!input.reference) throw new ApiError(400, 'Enter the ward-sale invoice number (sell from the POS to this admission first).');
    } else {
      for (const item of ind.items) await addIpdCharge(ctx, String(ind.admissionId), { kind: 'service', serviceId: String(item.serviceId), discount: 0 });
    }
    ind.status = 'fulfilled';
    ind.reference = input.reference;
  }
  ind.doneByName = ctx.user.name;
  ind.doneAt = new Date();
  await ind.save();
  await writeAudit(ctx, { action: `indent.${ind.status}`, entity: 'Indent', entityId: String(ind._id), entityLabel: `${ind.admissionLabel} · ${ind.kind}`, reason: input.reason });
  return ind;
}

/* ── Ward medicines check + discharge medicines ──────────── */

export const wardCheckSchema = z.object({ note: z.string().trim().min(3).max(300) });

/** Nurse confirms unused ward medicines went back to the pharmacy (returns are made on the POS). */
export async function checkWardMeds(ctx: ApiContext, admissionId: string, input: z.infer<typeof wardCheckSchema>) {
  nursingAccess(ctx);
  const adm = await loadAdmission(ctx, admissionId);
  assertOpen(adm);
  adm.wardMedsCheck = { at: new Date(), byName: ctx.user.name, note: input.note };
  await adm.save();
  await writeAudit(ctx, { action: 'admission.ward_meds_checked', entity: 'Admission', entityId: String(adm._id), entityLabel: admissionLabel(adm), newValue: input.note });
  return { ok: true };
}

export const dischargeMedsSchema = z.object({
  medicines: z
    .array(
      z.object({
        drug: z.string().trim().min(1).max(120),
        dose: text(60),
        frequency: text(40),
        duration: text(40),
        instructions: text(80),
        urdu: text(200),
      }),
    )
    .max(30),
});

/** Medicines to take home; the Urdu line is filled from the presets when left empty. Editable after discharge too. */
export async function saveDischargeMeds(ctx: ApiContext, admissionId: string, input: z.infer<typeof dischargeMedsSchema>) {
  nursingAccess(ctx);
  const adm = await loadAdmission(ctx, admissionId);
  adm.dischargeMedicines = input.medicines.map((m) => ({ ...m, urdu: m.urdu || urduFor({ dosage: m.frequency, instructions: m.instructions, duration: m.duration }) || undefined }));
  adm.markModified('dischargeMedicines');
  await adm.save();
  return adm.dischargeMedicines;
}

/* ── Nursing station board ───────────────────────────────── */

/** Every admitted patient in this branch with what the ward needs to act on now. */
export async function nursingBoard(ctx: ApiContext) {
  nursingAccess(ctx);
  const today = pkDate();
  const now = new Date();
  const adms = await Admission.find({ businessId: ctx.businessId, branchId: ctx.branchId, status: 'admitted' })
    .select('kind admissionNumber erNumber patientSnapshot stays vitals triage doctorId admittedAt')
    .lean();
  const ids = adms.map((a) => a._id);
  const [meds, indents, io] = await Promise.all([
    MedicationOrder.find({ admissionId: { $in: ids }, status: 'active' }).lean(),
    Indent.aggregate<{ _id: mongoose.Types.ObjectId; n: number }>([{ $match: { admissionId: { $in: ids }, status: 'requested' } }, { $group: { _id: '$admissionId', n: { $sum: 1 } } }]),
    NursingRecord.find({ admissionId: { $in: ids }, type: 'io', at: { $gte: pktAt(today, 0) } }).select('admissionId direction amountMl').lean(),
  ]);
  return adms
    .map((a) => {
      const mine = meds.filter((m) => String(m.admissionId) === String(a._id));
      const slots = mine.flatMap((m) => slotsForDay(m, today, now).map((s) => ({ ...s, drug: m.drug })));
      const stay = a.stays.at(-1);
      const v = a.vitals.at(-1);
      return {
        _id: String(a._id),
        label: admissionLabel(a),
        kind: a.kind,
        triage: a.triage,
        patient: a.patientSnapshot.name,
        ageSex: [a.patientSnapshot.age, a.patientSnapshot.gender?.[0]?.toUpperCase()].filter(Boolean).join(' / '),
        ward: stay?.wardName,
        bed: stay?.bedName,
        lastVitals: v ? { at: v.at, bp: v.bp, pulse: v.pulse, temp: v.temp, spo2: v.spo2 } : null,
        activeMeds: mine.length,
        dueNow: slots.filter((s) => s.state === 'due').map((s) => s.drug),
        overdue: slots.filter((s) => s.state === 'overdue').map((s) => s.drug),
        openIndents: indents.find((i) => String(i._id) === String(a._id))?.n ?? 0,
        io: ioBalance(io.filter((r) => String(r.admissionId) === String(a._id)) as { direction: 'intake' | 'output'; amountMl: number }[]),
      };
    })
    .sort((x, y) => y.overdue.length - x.overdue.length || y.dueNow.length - x.dueNow.length || String(x.ward).localeCompare(String(y.ward)));
}
