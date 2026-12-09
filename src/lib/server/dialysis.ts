import 'server-only';
import mongoose from 'mongoose';
import { z } from 'zod';
import { ApiError, type ApiContext } from './api';
import { writeAudit } from './audit';
import { nextSequence } from './sequence';
import { withTransaction } from './tx';
import { splitCheque } from '@/lib/dialysis';
import { pkDayRange } from '@/lib/tz';
import { DialysisClearance, DialysisEntry, DialysisUnit } from '@/models/Dialysis';
import { Patient } from '@/models/Patient';

/** Dialysis register (paper register columns), units, govt claim steps and cheques. */

const oid = z.string().refine((v) => mongoose.isValidObjectId(v), 'invalid id');
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date YYYY-MM-DD');
/** "YYYY-MM-DDTHH:mm" typed in Pakistan time. */
const pkDateTime = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'date & time')
  .transform((v) => new Date(`${v}:00+05:00`));
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const UNIT_MANAGERS = ['owner', 'manager', 'super_admin'];

// ── Units ────────────────────────────────────────────────────────────────

/** The branch's units; Unit 1 and Unit 2 are made the first time. */
export async function listUnits(ctx: ApiContext) {
  const scope = { businessId: ctx.businessId, branchId: ctx.branchId };
  if ((await DialysisUnit.countDocuments(scope)) === 0) {
    await DialysisUnit.insertMany([{ ...scope, name: 'Unit 1' }, { ...scope, name: 'Unit 2' }]);
  }
  return DialysisUnit.find(scope).sort({ isActive: -1, name: 1 }).lean();
}

export const unitSchema = z.object({ name: z.string().trim().min(1).max(40), isActive: z.boolean().default(true) });

export async function saveUnit(ctx: ApiContext, input: z.infer<typeof unitSchema>, id?: string) {
  if (!UNIT_MANAGERS.includes(ctx.user.role)) throw new ApiError(403, 'Only owner or manager can manage dialysis units.');
  const scope = { businessId: ctx.businessId, branchId: ctx.branchId };
  const clash = await DialysisUnit.findOne({ ...scope, name: { $regex: `^${escapeRegex(input.name)}$`, $options: 'i' }, ...(id ? { _id: { $ne: id } } : {}) }).lean();
  if (clash) throw new ApiError(409, `A unit named "${clash.name}" already exists.`);
  const doc = id ? await DialysisUnit.findOneAndUpdate({ _id: id, ...scope }, input, { new: true }) : await DialysisUnit.create({ ...scope, ...input });
  if (!doc) throw new ApiError(404, 'Unit not found.');
  // Keep the name shown on register rows in step.
  if (id) await DialysisEntry.updateMany({ ...scope, unitId: doc._id }, { unitName: doc.name });
  await writeAudit(ctx, { action: id ? 'dialysis.unit_update' : 'dialysis.unit', entity: 'DialysisUnit', entityId: String(doc._id), entityLabel: `${doc.name}${doc.isActive ? '' : ' (off)'}` });
  return doc;
}

// ── Register entries ─────────────────────────────────────────────────────

export const entrySchema = z.object({
  unitId: oid,
  patientId: oid.optional(),
  visitingId: text(40),
  mrNumber: text(20),
  admittedAt: pkDateTime,
  patientName: z.string().trim().min(2).max(80),
  guardianRelation: z.enum(['S/O', 'D/O', 'W/O', 'B/O']).optional(),
  guardianName: text(80),
  age: text(20),
  address: text(200),
  cnic: text(20),
  phone: text(30),
  vitals: text(200),
  nextOfKinName: text(80),
  nextOfKinRelation: text(40),
  procedure: text(200),
  payerType: z.enum(['ssp', 'private']).default('ssp'),
  dischargedAt: pkDateTime.optional(),
  finalDiagnosis: text(300),
  signedBy: text(80),
  sessions: z.coerce.number().int().min(1).max(1000).default(1),
  docsScanned: z.boolean().default(false),
  docsSubmitted: z.boolean().default(false),
  chequeReleased: z.boolean().default(false),
});
export type EntryInput = z.infer<typeof entrySchema>;

const SEQ_KEY = (ctx: ApiContext) => `dialysis_register:${ctx.branchId}`;

async function loadUnit(ctx: ApiContext, unitId: string, currentUnitId?: string) {
  const u = await DialysisUnit.findOne({ _id: unitId, businessId: ctx.businessId, branchId: ctx.branchId }).lean();
  // A turned-off unit can stay on rows that already had it, but not be picked anew.
  if (!u || (!u.isActive && String(u._id) !== currentUnitId)) throw new ApiError(404, 'Dialysis unit not found or turned off.');
  return u;
}

async function linkedPatient(ctx: ApiContext, patientId?: string) {
  if (!patientId) return null;
  const p = await Patient.findOne({ _id: patientId, businessId: ctx.businessId, isDeleted: false }).select('_id mrNumber').lean();
  if (!p) throw new ApiError(404, 'Patient not found.');
  return p;
}

function checkDates(input: EntryInput) {
  if (input.dischargedAt && input.dischargedAt < input.admittedAt) throw new ApiError(400, 'Discharge time is before admission time.');
}

export async function createEntry(ctx: ApiContext, input: EntryInput) {
  checkDates(input);
  const [p, unit] = await Promise.all([linkedPatient(ctx, input.patientId), loadUnit(ctx, input.unitId)]);
  const srNo = await nextSequence(ctx.businessId, SEQ_KEY(ctx));
  const doc = await DialysisEntry.create({
    businessId: ctx.businessId,
    branchId: ctx.branchId,
    srNo,
    ...input,
    unitId: unit._id,
    unitName: unit.name,
    patientId: p?._id,
    mrNumber: input.mrNumber ?? (p ? String(p.mrNumber) : undefined),
    signedBy: input.signedBy ?? ctx.user.name,
    chequeReleasedAt: input.chequeReleased ? new Date() : undefined,
    createdByName: ctx.user.name,
  });
  await writeAudit(ctx, { action: 'dialysis.entry', entity: 'DialysisEntry', entityId: String(doc._id), entityLabel: `#${srNo} ${doc.patientName} · ${unit.name}` });
  return doc;
}

export async function updateEntry(ctx: ApiContext, id: string, input: EntryInput) {
  checkDates(input);
  const old = await DialysisEntry.findOne({ _id: id, businessId: ctx.businessId, branchId: ctx.branchId, isDeleted: false }).lean();
  if (!old) throw new ApiError(404, 'Entry not found.');
  if (old.clearanceId) {
    if (input.sessions !== old.sessions) throw new ApiError(400, 'Sessions are locked: this patient is on a released cheque. Undo that cheque first.');
    if (!input.chequeReleased) throw new ApiError(400, 'This patient is on a released cheque. Undo that cheque (Govt cheques tab) to unmark.');
  }
  const [p, unit] = await Promise.all([linkedPatient(ctx, input.patientId), loadUnit(ctx, input.unitId, old.unitId ? String(old.unitId) : undefined)]);
  // Fields left empty are cleared, so unset what the form did not send.
  const keys = Object.keys(entrySchema.shape) as (keyof EntryInput)[];
  const $set: Record<string, unknown> = { unitName: unit.name };
  const $unset: Record<string, 1> = {};
  for (const k of keys) {
    const v = k === 'patientId' ? p?._id : k === 'mrNumber' ? (input.mrNumber ?? (p ? String(p.mrNumber) : undefined)) : input[k];
    if (v === undefined) $unset[k] = 1;
    else $set[k] = v;
  }
  if (input.chequeReleased && !old.chequeReleased) $set.chequeReleasedAt = new Date();
  if (!input.chequeReleased) $unset.chequeReleasedAt = 1;
  const doc = await DialysisEntry.findOneAndUpdate({ _id: id }, { $set, ...(Object.keys($unset).length ? { $unset } : {}) }, { new: true });
  await writeAudit(ctx, { action: 'dialysis.entry_update', entity: 'DialysisEntry', entityId: id, entityLabel: `#${old.srNo} ${input.patientName}` });
  return doc;
}

export async function deleteEntry(ctx: ApiContext, id: string) {
  const e = await DialysisEntry.findOne({ _id: id, businessId: ctx.businessId, branchId: ctx.branchId, isDeleted: false });
  if (!e) throw new ApiError(404, 'Entry not found.');
  if (e.clearanceId) throw new ApiError(400, 'This patient is on a released cheque. Undo that cheque first.');
  e.isDeleted = true;
  await e.save();
  await writeAudit(ctx, { action: 'dialysis.entry_delete', entity: 'DialysisEntry', entityId: id, entityLabel: `#${e.srNo} ${e.patientName}` });
  return { ok: true };
}

export const STAGES = ['not_scanned', 'scanned', 'submitted', 'released'] as const;
type Stage = (typeof STAGES)[number];
/** Where a row is in the govt claim: the furthest step reached. */
const STAGE_FILTER: Record<Stage, Record<string, unknown>> = {
  not_scanned: { docsScanned: { $ne: true }, docsSubmitted: { $ne: true }, chequeReleased: { $ne: true } },
  scanned: { docsScanned: true, docsSubmitted: { $ne: true }, chequeReleased: { $ne: true } },
  submitted: { docsSubmitted: true, chequeReleased: { $ne: true } },
  released: { chequeReleased: true },
};

export const listQuery = z.object({
  q: z.string().trim().max(80).optional(),
  from: day.optional(),
  to: day.optional(),
  unitId: oid.optional(),
  stage: z.enum(['all', ...STAGES]).default('all'),
  payer: z.enum(['all', 'ssp', 'private']).default('all'),
  page: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export async function listEntries(ctx: ApiContext, query: z.infer<typeof listQuery>) {
  const base: Record<string, unknown> = { businessId: ctx.businessId, branchId: ctx.branchId, isDeleted: false };
  if (query.unitId) base.unitId = new mongoose.Types.ObjectId(query.unitId);
  if (query.payer !== 'all') base.payerType = query.payer;
  if (query.from || query.to) {
    base.admittedAt = {
      ...(query.from ? { $gte: pkDayRange(query.from).start } : {}),
      ...(query.to ? { $lte: pkDayRange(query.to).end } : {}),
    };
  }
  if (query.q) {
    const rx = { $regex: escapeRegex(query.q), $options: 'i' };
    const or: Record<string, unknown>[] = [{ patientName: rx }, { guardianName: rx }, { mrNumber: rx }, { visitingId: rx }, { cnic: rx }, { phone: rx }];
    if (/^\d+$/.test(query.q)) or.push({ srNo: Number(query.q) });
    base.$or = or;
  }
  const filter = query.stage === 'all' ? base : { ...base, ...STAGE_FILTER[query.stage] };
  const [rows, total, ...counts] = await Promise.all([
    DialysisEntry.find(filter).sort({ admittedAt: -1, srNo: -1 }).skip(query.page * query.limit).limit(query.limit).lean(),
    DialysisEntry.countDocuments(filter),
    ...STAGES.map((s) => DialysisEntry.countDocuments({ ...base, ...STAGE_FILTER[s] })),
  ]);
  return { rows, total, stageCounts: Object.fromEntries(STAGES.map((s, i) => [s, counts[i]])) as Record<Stage, number> };
}

export const bulkSchema = z.object({
  entryIds: z.array(oid).min(1).max(1000),
  field: z.enum(['docsScanned', 'docsSubmitted', 'chequeReleased']),
  value: z.boolean(),
});

/**
 * Set one claim step on many rows. Cheque released ON with an amount goes
 * through createClearance; this one marks it without an amount (old cheques),
 * and unmarking skips rows that are on a recorded cheque.
 */
export async function bulkStatus(ctx: ApiContext, input: z.infer<typeof bulkSchema>) {
  const ids = [...new Set(input.entryIds)].map((i) => new mongoose.Types.ObjectId(i));
  const filter: Record<string, unknown> = { _id: { $in: ids }, businessId: ctx.businessId, branchId: ctx.branchId, isDeleted: false };
  let update: Record<string, unknown> = { [input.field]: input.value };
  let skipped = 0;
  if (input.field === 'chequeReleased') {
    if (input.value) update = { $set: { chequeReleased: true, chequeReleasedAt: new Date() } };
    else {
      skipped = await DialysisEntry.countDocuments({ ...filter, clearanceId: { $exists: true } });
      filter.clearanceId = { $exists: false };
      update = { $set: { chequeReleased: false }, $unset: { chequeReleasedAt: 1 } };
    }
    if (input.value) filter.chequeReleased = { $ne: true };
  }
  const res = await DialysisEntry.updateMany(filter, update);
  await writeAudit(ctx, { action: 'dialysis.bulk_status', entity: 'DialysisEntry', entityLabel: `${input.field} = ${input.value} · ${res.modifiedCount} rows`, newValue: { ids: input.entryIds } });
  return { updated: res.modifiedCount, skipped };
}

// ── Govt cheques ─────────────────────────────────────────────────────────

export const clearSchema = z.object({
  entryIds: z.array(oid).min(1).max(2000),
  grossAmount: z.coerce.number().positive().max(1e10),
  taxType: z.enum(['percent', 'fixed']).default('percent'),
  taxValue: z.coerce.number().min(0).max(1e10).default(0),
  chequeNo: text(40),
  chequeDate: day.optional(),
  bank: text(80),
  note: text(300),
});

/** A released govt cheque: gross minus tax, the rest shared by each patient's sessions. */
export async function createClearance(ctx: ApiContext, input: z.infer<typeof clearSchema>) {
  if (input.taxType === 'percent' && input.taxValue > 100) throw new ApiError(400, 'Tax percent cannot be more than 100.');
  if (input.taxType === 'fixed' && input.taxValue > input.grossAmount) throw new ApiError(400, 'Tax is more than the cheque amount.');
  const ids = [...new Set(input.entryIds)].map((i) => new mongoose.Types.ObjectId(i));
  return withTransaction(async (session) => {
    const entries = await DialysisEntry.find({ _id: { $in: ids }, businessId: ctx.businessId, branchId: ctx.branchId, isDeleted: false }).session(session ?? null).lean();
    if (entries.length !== ids.length) throw new ApiError(404, 'Some entries were not found. Refresh and try again.');
    const done = entries.filter((e) => e.clearanceId || e.chequeReleased);
    if (done.length) throw new ApiError(409, `Cheque already released for: ${done.map((e) => `#${e.srNo} ${e.patientName}`).join(', ')}.`);
    entries.sort((a, b) => a.srNo - b.srNo);
    const split = splitCheque(entries.map((e) => ({ id: String(e._id), sessions: e.sessions ?? 1 })), input.grossAmount, input.taxType, input.taxValue);
    const [c] = await DialysisClearance.create(
      [
        {
          businessId: ctx.businessId,
          branchId: ctx.branchId,
          grossAmount: split.gross,
          taxType: input.taxType,
          taxValue: input.taxValue,
          taxAmount: split.tax,
          netAmount: split.net,
          totalSessions: split.totalSessions,
          perSessionNet: split.perSessionNet,
          chequeNo: input.chequeNo,
          chequeDate: input.chequeDate,
          bank: input.bank,
          note: input.note,
          entryIds: entries.map((e) => e._id),
          entries: entries.map((e, i) => ({ srNo: e.srNo, patientName: e.patientName, mrNumber: e.mrNumber, unitName: e.unitName, admittedAt: e.admittedAt, ...split.rows[i] })),
          createdByName: ctx.user.name,
        },
      ],
      { session },
    );
    const now = new Date();
    const res = await DialysisEntry.bulkWrite(
      entries.map((e, i) => ({
        updateOne: {
          filter: { _id: e._id, clearanceId: { $exists: false }, chequeReleased: { $ne: true } },
          update: { $set: { chequeReleased: true, chequeReleasedAt: now, clearanceId: c._id, govtGross: split.rows[i].gross, govtTax: split.rows[i].tax, govtNet: split.rows[i].net } },
        },
      })) as never,
      { session },
    );
    if (res.modifiedCount !== entries.length) throw new ApiError(409, 'Some patients were updated by someone else just now. Refresh and try again.');
    await writeAudit(ctx, {
      action: 'dialysis.cheque',
      entity: 'DialysisClearance',
      entityId: String(c._id),
      entityLabel: `${entries.length} patients · ${split.totalSessions} sessions · gross ${split.gross} − tax ${split.tax} = ${split.net}${input.chequeNo ? ` · cheque ${input.chequeNo}` : ''}`,
    });
    return c;
  });
}

export async function listClearances(ctx: ApiContext) {
  return DialysisClearance.find({ businessId: ctx.businessId, branchId: ctx.branchId }).sort({ createdAt: -1 }).limit(200).lean();
}

/** Undo a cheque entered by mistake: its patients go back to "cheque not released". */
export async function deleteClearance(ctx: ApiContext, id: string) {
  if (!['owner', 'manager', 'accountant', 'super_admin'].includes(ctx.user.role)) throw new ApiError(403, 'Only owner, manager or accountant can undo a cheque.');
  return withTransaction(async (session) => {
    const c = await DialysisClearance.findOneAndDelete({ _id: id, businessId: ctx.businessId, branchId: ctx.branchId }, { session });
    if (!c) throw new ApiError(404, 'Cheque record not found.');
    await DialysisEntry.updateMany(
      { clearanceId: c._id },
      { $set: { chequeReleased: false }, $unset: { clearanceId: 1, chequeReleasedAt: 1, govtGross: 1, govtTax: 1, govtNet: 1 } },
      { session },
    );
    await writeAudit(ctx, { action: 'dialysis.cheque_undo', entity: 'DialysisClearance', entityId: id, entityLabel: `${c.entryIds.length} patients · net ${c.netAmount}`, oldValue: { chequeNo: c.chequeNo, gross: c.grossAmount, tax: c.taxAmount } });
    return { ok: true };
  });
}
