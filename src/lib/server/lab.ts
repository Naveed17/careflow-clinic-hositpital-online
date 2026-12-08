import 'server-only';
import mongoose, { type ClientSession } from 'mongoose';
import { z } from 'zod';
import { ApiError, type ApiContext } from './api';
import { nextSequence } from './sequence';
import { writeAudit } from './audit';
import { withTransaction } from './tx';
import { DiagnosticOrder, type DiagnosticOrderDoc } from '@/models/DiagnosticOrder';
import { Service } from '@/models/Service';
import { Patient } from '@/models/Patient';
import { Token, type TokenDoc } from '@/models/Token';
import { Admission } from '@/models/Admission';
import { Doctor } from '@/models/Doctor';
import { Department } from '@/models/Department';
import { flagFor, isCritical, rangeFor, rangeText, turnaroundMinutes, type LabParameter } from '@/lib/lab';
import { guessNarrativeType } from '@/lib/labNarrative';
import { LAB_TEST_CATALOG } from '@/lib/labCatalog';
import { FULL_LAB_CATALOG } from '@/lib/labCatalogFull';
import { padToken } from '@/lib/opd';

export const LAB_SEQ = 'lab';

/**
 * Creates one DiagnosticOrder for every lab/radiology line on the token that
 * has none yet. Called inside the token's transaction.
 */
export async function createOrdersForToken(ctx: ApiContext, token: TokenDoc, session?: ClientSession): Promise<void> {
  const lines = token.charges.filter((c) => c.kind === 'service' && c.serviceId && c.status === 'pending');
  if (lines.length === 0) return;
  const existing = await DiagnosticOrder.find({ businessId: ctx.businessId, 'source.id': token._id }).select('source.lineId').session(session ?? null).lean();
  const done = new Set(existing.map((o) => String(o.source.lineId)));
  const todo = lines.filter((l) => !done.has(String(l._id)));
  if (todo.length === 0) return;

  const [services, patient] = await Promise.all([
    Service.find({ _id: { $in: todo.map((l) => l.serviceId!) }, businessId: ctx.businessId }).session(session ?? null).lean(),
    Patient.findById(token.patientId).session(session ?? null).lean(),
  ]);
  const byId = new Map(services.map((s) => [String(s._id), s]));
  for (const line of todo) {
    const svc = byId.get(String(line.serviceId));
    if (!svc || (svc.category !== 'lab' && svc.category !== 'radiology')) continue;
    const labNumber = await nextSequence(ctx.businessId, LAB_SEQ, { session });
    await DiagnosticOrder.create(
      [
        {
          businessId: ctx.businessId,
          branchId: token.branchId,
          labNumber,
          source: { kind: 'token', id: token._id, lineId: line._id, label: `Token #${padToken(token.tokenNumber)}` },
          patientId: token.patientId,
          patientSnapshot: {
            name: patient?.name ?? token.patientSnapshot.name,
            mrNumber: patient?.mrNumber ?? token.patientSnapshot.mrNumber,
            age: patient?.age,
            ageUnit: patient?.ageUnit,
            gender: patient?.gender,
            guardian: token.patientSnapshot.guardian,
          },
          serviceId: svc._id,
          testName: svc.name,
          category: svc.category,
          reportFormat: svc.category === 'radiology' ? 'narrative' : (svc.reportFormat ?? 'numeric'),
          orderedByDoctorId: token.doctorId ?? token.orderedByDoctorId,
          priority: token.type === 'emergency' ? 'stat' : 'routine',
        },
      ],
      { session },
    );
  }
}

/** Line refunded to zero, or token cancelled → its open orders are cancelled. */
export async function cancelOrders(ctx: ApiContext, tokenId: mongoose.Types.ObjectId, lineIds: mongoose.Types.ObjectId[] | 'all', session?: ClientSession) {
  await DiagnosticOrder.updateMany(
    {
      businessId: ctx.businessId,
      'source.id': tokenId,
      status: { $in: ['pending', 'processing'] },
      ...(lineIds === 'all' ? {} : { 'source.lineId': { $in: lineIds } }),
    },
    { $set: { status: 'cancelled' } },
    { session },
  );
}

/** Keeps the token's charge line status in step with the lab (shown on the token bill). */
async function syncLine(order: DiagnosticOrderDoc, session?: ClientSession) {
  if (order.status === 'cancelled') return;
  const filter = { _id: order.source.id, 'charges._id': order.source.lineId };
  const update = { $set: { 'charges.$.status': order.status } };
  if (order.source.kind === 'token') await Token.updateOne(filter, update, { session });
  else await (await import('@/models/Admission')).Admission.updateOne(filter, update, { session });
}

/* ── Queue ───────────────────────────────────────────────── */

export async function listOrders(ctx: ApiContext, q: { status?: string | null; from?: string | null; to?: string | null; search?: string | null; categories?: ('lab' | 'radiology')[] }) {
  const filter: Record<string, unknown> = { businessId: ctx.businessId, branchId: ctx.branchId };
  if (q.categories) filter.category = { $in: q.categories };
  if (q.status && q.status !== 'all') {
    filter.status = q.status === 'open' ? { $in: ['pending', 'processing'] } : q.status;
  } else {
    filter.status = { $ne: 'cancelled' };
  }
  if (q.from || q.to) {
    const range: Record<string, Date> = {};
    if (q.from) range.$gte = new Date(`${q.from}T00:00:00+05:00`);
    if (q.to) range.$lte = new Date(`${q.to}T23:59:59.999+05:00`);
    filter.createdAt = range;
  }
  const s = (q.search ?? '').trim();
  if (s) {
    const rx = { $regex: s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    filter.$or = [{ 'patientSnapshot.name': rx }, { testName: rx }, ...(/^\d+$/.test(s) ? [{ labNumber: Number(s) }, { 'patientSnapshot.mrNumber': Number(s) }] : [])];
  }
  // Open work first (STAT on top), then newest.
  const rows = await DiagnosticOrder.find(filter).sort({ createdAt: -1 }).limit(300).lean();
  const rank = (o: DiagnosticOrderDoc) => (o.status === 'ready' ? 2 : o.priority === 'stat' ? 0 : 1);
  return rows.sort((a, b) => rank(a) - rank(b) || +b.createdAt - +a.createdAt);
}

export async function getOrder(ctx: ApiContext, id: string) {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid order.');
  const order = await DiagnosticOrder.findOne({ _id: id, businessId: ctx.businessId, branchId: ctx.branchId }).lean();
  if (!order) throw new ApiError(404, 'Lab order not found.');
  const service = await Service.findById(order.serviceId).lean();
  // Parameters with the range that applies to THIS patient.
  const parameters = (service?.parameters ?? []).map((p) => {
    const range = rangeFor(p, order.patientSnapshot);
    return { ...p, range, rangeText: rangeText(p, range) };
  });
  // Trend: the 2 earlier final reports of the same test for this patient (phase 9).
  const previous = await DiagnosticOrder.find({
    businessId: ctx.businessId,
    patientId: order.patientId,
    serviceId: order.serviceId,
    status: 'ready',
    _id: { $ne: order._id },
    createdAt: { $lt: order.createdAt },
  })
    .sort({ createdAt: -1 })
    .limit(2)
    .select('labNumber reportedAt results.key results.value results.flag')
    .lean();
  const narrativeType =
    order.reportFormat === 'narrative' || order.category === 'radiology' ? (service?.narrativeType ?? guessNarrativeType(order.testName)) : null;
  const extra = await reportExtras(ctx, order, service?.departmentId);
  return { order, parameters, specimen: service?.specimen ?? null, method: service?.method ?? null, reportNote: service?.reportNote ?? null, narrativeType, previous, ...extra };
}

/** Header details for the printed report: department, patient contact / CNIC and the consultant. */
async function reportExtras(ctx: ApiContext, order: DiagnosticOrderDoc, departmentId?: mongoose.Types.ObjectId) {
  const src = order.source as { kind: 'token' | 'admission'; id: mongoose.Types.ObjectId };
  const [patient, dept, from] = await Promise.all([
    Patient.findOne({ _id: order.patientId, businessId: ctx.businessId }).select('phone cnic').lean(),
    departmentId ? Department.findById(departmentId).select('name').lean() : null,
    src?.id
      ? src.kind === 'admission'
        ? Admission.findById(src.id).select('doctorId').lean()
        : Token.findById(src.id).select('doctorId orderedByDoctorId').lean()
      : null,
  ]);
  const f = from as { doctorId?: mongoose.Types.ObjectId; orderedByDoctorId?: mongoose.Types.ObjectId } | null;
  const doctorId = f?.doctorId ?? f?.orderedByDoctorId;
  const doctor = doctorId ? await Doctor.findById(doctorId).select('name').lean() : null;
  const section = catalog().find((t) => t.name.toLowerCase() === order.testName.toLowerCase())?.section;
  return {
    department: (dept as { name?: string } | null)?.name ?? (section && section !== 'Starter list' ? section : null),
    patientPhone: patient?.phone ?? null,
    patientCnic: patient?.cnic ?? null,
    consultant: doctor?.name ?? null,
  };
}

/* ── Results ─────────────────────────────────────────────── */

export const resultSchema = z.object({
  /** "processing" = sample taken / work started; "ready" = report final. */
  status: z.enum(['processing', 'ready']),
  values: z.record(z.string(), z.string().max(200)).default({}),
  findings: z.string().max(5000).optional(),
  impression: z.string().max(2000).optional(),
  remarks: z.string().max(1000).optional(),
  priority: z.enum(['routine', 'stat']).optional(),
  measurements: z
    .array(z.object({ label: z.string().trim().min(1).max(40), value: z.string().trim().max(60).optional(), unit: z.string().trim().max(20).optional() }))
    .max(30)
    .optional(),
  /** Required when a result is critical: who was told (doctor / nurse). */
  criticalNote: z.string().trim().max(300).optional(),
});

export async function saveResult(ctx: ApiContext, id: string, input: z.infer<typeof resultSchema>) {
  const { order: plain } = await getOrder(ctx, id);
  if (plain.status === 'cancelled') throw new ApiError(400, 'This order is cancelled.');
  const service = await Service.findById(plain.serviceId).lean();
  const params: LabParameter[] = service?.parameters ?? [];

  const results = params.map((p) => {
    if (p.input === 'heading') return { key: p.key, name: p.name, heading: true, value: '', range: '', flag: '' as const, critical: false };
    const value = (input.values[p.key] ?? '').trim();
    const range = rangeFor(p, plain.patientSnapshot);
    return { key: p.key, name: p.name, unit: p.unit, value, range: rangeText(p, range), flag: flagFor(p, value, range), critical: isCritical(p, value) };
  });
  if (input.status === 'ready') {
    if (plain.reportFormat === 'numeric' && params.length > 0 && results.every((r) => !r.value)) {
      throw new ApiError(400, 'Enter at least one result before marking it ready.');
    }
    if (plain.reportFormat === 'narrative' && !input.findings?.trim() && !input.impression?.trim()) {
      throw new ApiError(400, 'Write the findings or impression before marking it ready.');
    }
    if (results.some((r) => r.critical) && !input.criticalNote?.trim()) {
      throw new ApiError(400, 'A result is CRITICAL. Write who you informed (doctor / nurse) before marking it ready.');
    }
  }

  const order = await withTransaction(async (session) => {
    const doc = await DiagnosticOrder.findById(plain._id).session(session ?? null);
    if (!doc) throw new ApiError(404, 'Lab order not found.');
    const wasReady = doc.status === 'ready';
    doc.results = results as never;
    doc.findings = input.findings;
    doc.impression = input.impression;
    doc.remarks = input.remarks;
    if (input.measurements) doc.measurements = input.measurements as never;
    doc.criticalNote = input.criticalNote || undefined;
    // A verified report that is changed needs verifying again.
    if (doc.verifiedAt) {
      doc.verifiedAt = undefined;
      doc.verifiedById = undefined;
      doc.verifiedByName = undefined;
    }
    if (input.priority) doc.priority = input.priority;
    if (!doc.sampleCollectedAt) {
      doc.sampleCollectedAt = new Date();
      doc.sampleCollectedByName = ctx.user.name;
    }
    doc.status = input.status;
    doc.enteredBy = ctx.user.id;
    doc.enteredByName = ctx.user.name;
    if (input.status === 'ready' && !wasReady) doc.reportedAt = new Date();
    await doc.save({ session });
    await syncLine(doc, session);
    return { doc, wasReady };
  });

  // Changing a report that was already given out is worth a log line.
  if (order.wasReady) {
    await writeAudit(ctx, {
      action: 'lab.report_edit',
      entity: 'DiagnosticOrder',
      entityId: String(order.doc._id),
      entityLabel: `LAB-${order.doc.labNumber} · ${order.doc.testName} · ${order.doc.patientSnapshot.name}`,
      oldValue: plain.results,
      newValue: results,
    });
  }
  return order.doc;
}

/* ── Sample steps and verification (phase 9) ─────────────── */

export const sampleSchema = z.object({ step: z.enum(['collected', 'received']) });

/** Sample collected (ward / counter) → received in the lab. Turnaround reports use these. */
export async function sampleStep(ctx: ApiContext, id: string, input: z.infer<typeof sampleSchema>) {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid order.');
  const doc = await DiagnosticOrder.findOne({ _id: id, businessId: ctx.businessId, branchId: ctx.branchId });
  if (!doc) throw new ApiError(404, 'Lab order not found.');
  if (doc.status === 'cancelled' || doc.status === 'ready') throw new ApiError(400, `This order is ${doc.status}.`);
  const now = new Date();
  if (input.step === 'collected') {
    if (doc.sampleCollectedAt) throw new ApiError(400, 'Sample already collected.');
    doc.sampleCollectedAt = now;
    doc.sampleCollectedByName = ctx.user.name;
  } else {
    if (doc.sampleReceivedAt) throw new ApiError(400, 'Sample already received.');
    if (!doc.sampleCollectedAt) {
      doc.sampleCollectedAt = now;
      doc.sampleCollectedByName = ctx.user.name;
    }
    doc.sampleReceivedAt = now;
    doc.sampleReceivedByName = ctx.user.name;
  }
  if (doc.status === 'pending') doc.status = 'processing';
  await doc.save();
  await syncLine(doc);
  return doc;
}

/** Pathologist / radiologist signs off a final report; someone other than the person who entered it (the owner may do both). */
export async function verifyOrder(ctx: ApiContext, id: string) {
  if (!['owner', 'manager', 'doctor', 'medical_officer', 'lab_tech', 'radiology_tech', 'super_admin'].includes(ctx.user.role)) throw new ApiError(403, 'Your role cannot verify reports.');
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid order.');
  const doc = await DiagnosticOrder.findOne({ _id: id, businessId: ctx.businessId, branchId: ctx.branchId });
  if (!doc) throw new ApiError(404, 'Lab order not found.');
  if (doc.status !== 'ready') throw new ApiError(400, 'Only a final (ready) report can be verified.');
  if (doc.verifiedAt) throw new ApiError(400, 'Already verified.');
  if (String(doc.enteredBy) === String(ctx.user.id) && ctx.user.role !== 'owner') throw new ApiError(400, 'Someone other than the person who entered it must verify.');
  doc.verifiedAt = new Date();
  doc.verifiedById = ctx.user.id;
  doc.verifiedByName = ctx.user.name;
  await doc.save();
  await writeAudit(ctx, { action: 'lab.verify', entity: 'DiagnosticOrder', entityId: String(doc._id), entityLabel: `LAB-${doc.labNumber} · ${doc.testName}` });
  return doc;
}

/* ── Turnaround and volume (phase 9) ─────────────────────── */

export async function labTatReport(ctx: ApiContext, from: string, to: string) {
  const rows = await DiagnosticOrder.find({
    businessId: ctx.businessId,
    branchId: ctx.branchId,
    status: { $ne: 'cancelled' },
    createdAt: { $gte: new Date(`${from}T00:00:00+05:00`), $lte: new Date(`${to}T23:59:59.999+05:00`) },
  })
    .select('serviceId testName category priority status createdAt reportedAt results.critical')
    .lean();
  const services = await Service.find({ _id: { $in: [...new Set(rows.map((r) => String(r.serviceId)))] } })
    .select('turnaroundHours')
    .lean();
  const target = new Map(services.map((s) => [String(s._id), s.turnaroundHours ?? null]));
  const by = new Map<string, { test: string; category: string; total: number; stat: number; critical: number; tat: number[]; late: number; target: number | null }>();
  for (const r of rows) {
    const k = String(r.serviceId);
    const row = by.get(k) ?? { test: r.testName, category: r.category, total: 0, stat: 0, critical: 0, tat: [], late: 0, target: target.get(k) ?? null };
    row.total += 1;
    if (r.priority === 'stat') row.stat += 1;
    if (r.results?.some((x) => x.critical)) row.critical += 1;
    const t = turnaroundMinutes(r);
    if (t !== null) {
      row.tat.push(t);
      if (row.target && t > row.target * 60) row.late += 1;
    }
    by.set(k, row);
  }
  const avg = (a: number[]) => (a.length ? Math.round(a.reduce((s, x) => s + x, 0) / a.length) : null);
  const median = (a: number[]) => {
    if (!a.length) return null;
    const s = [...a].sort((x, y) => x - y);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
  };
  const tests = [...by.values()]
    .map((r) => ({
      test: r.test,
      category: r.category,
      total: r.total,
      ready: r.tat.length,
      pending: r.total - r.tat.length,
      stat: r.stat,
      critical: r.critical,
      avgMinutes: avg(r.tat),
      medianMinutes: median(r.tat),
      targetHours: r.target,
      late: r.late,
    }))
    .sort((a, b) => b.total - a.total);
  const all = rows.map((r) => turnaroundMinutes(r)).filter((x): x is number => x !== null);
  return {
    from,
    to,
    total: rows.length,
    ready: all.length,
    stat: rows.filter((r) => r.priority === 'stat').length,
    critical: rows.filter((r) => r.results?.some((x) => x.critical)).length,
    avgMinutes: avg(all),
    tests,
  };
}

/* ── Catalogue ───────────────────────────────────────────── */

/** Common panic limits filled in on import (the owner can change them per test). */
const DEFAULT_CRITICAL: Record<string, { low?: number; high?: number }> = {
  hb: { low: 7, high: 20 },
  hct: { low: 20, high: 60 },
  wbc: { low: 2, high: 30 },
  plt: { low: 50, high: 1000 },
  fbs: { low: 50, high: 400 },
  rbs: { low: 50, high: 400 },
  na: { low: 120, high: 160 },
  k: { low: 2.8, high: 6.2 },
  crea: { high: 5 },
  urea: { high: 150 },
};

interface CatalogEntry {
  key: string;
  set: 'full' | 'starter';
  name: string;
  section: string;
  specimen: string;
  method?: string;
  price: number;
  tat?: number;
  outsourced?: boolean;
  note?: string;
  stdRange?: boolean;
  parameters: LabParameter[];
}

const pair = (p?: [number | null, number | null]) => (p && (p[0] != null || p[1] != null) ? { low: p[0], high: p[1] } : undefined);

/** Both lists in one shape: the full Pakistani list first, then CareFlow's short starter list. */
function catalog(): CatalogEntry[] {
  const full = FULL_LAB_CATALOG.map(
    (t): CatalogEntry => ({
      key: t.key,
      set: 'full',
      name: t.name,
      section: t.section,
      specimen: t.specimen,
      method: t.method,
      price: t.price,
      tat: t.tat,
      outsourced: t.outsourced,
      note: t.note,
      stdRange: t.stdRange,
      parameters: t.params.map((p) => ({
        key: p.key,
        name: p.name,
        unit: p.unit || undefined,
        input: p.input,
        normalText: p.normal,
        rangeLabel: p.label,
        options: p.options,
        bands: p.bands,
        ranges: { all: pair(p.all), male: pair(p.male), female: pair(p.female), child: pair(p.child) },
        critical: DEFAULT_CRITICAL[p.key],
      })),
    }),
  );
  const starter = LAB_TEST_CATALOG.map(
    (t): CatalogEntry => ({
      key: `starter:${t.key}`,
      set: 'starter',
      name: t.name,
      section: 'Starter list',
      specimen: t.specimen,
      method: t.method,
      price: 0,
      parameters: t.parameters.map((p) => ({
        key: p.id,
        name: p.name,
        unit: p.unit || undefined,
        input: p.input,
        normalText: p.qualitativeNormal,
        rangeLabel: p.rangeLabel && p.rangeLow == null && p.rangeHigh == null ? p.rangeLabel : undefined,
        ranges: p.rangeLow != null || p.rangeHigh != null ? { all: { low: p.rangeLow, high: p.rangeHigh } } : {},
        critical: DEFAULT_CRITICAL[p.id],
      })),
    }),
  );
  return [...full, ...starter];
}

/** Ready-made tests with parameters and ranges, for one-click import. */
export function commonTests() {
  return catalog().map((t) => ({
    key: t.key,
    set: t.set,
    name: t.name,
    section: t.section,
    specimen: t.specimen,
    price: t.price,
    outsourced: !!t.outsourced,
    stdRange: !!t.stdRange,
    parameterCount: t.parameters.filter((p) => p.input !== 'heading').length,
  }));
}

export const importSchema = z.object({
  tests: z.array(z.object({ key: z.string(), price: z.coerce.number().min(0).max(1_000_000) })).min(1).max(300),
  /** Also replace the parameters / ranges of tests that are already set up (the price is kept). */
  overwrite: z.boolean().default(false),
});

const escapeRx = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export async function importCommonTests(ctx: ApiContext, input: z.infer<typeof importSchema>) {
  if (!['owner', 'manager'].includes(ctx.user.role)) throw new ApiError(403, 'Only the owner or manager can change the test list.');
  const all = catalog();
  let added = 0;
  let updated = 0;
  let skipped = 0;
  for (const item of input.tests) {
    const def = all.find((t) => t.key === item.key);
    if (!def) continue;
    const lab = {
      parameters: def.parameters,
      specimen: def.specimen,
      method: def.method,
      reportNote: def.note,
      turnaroundHours: def.tat,
      inHouse: !def.outsourced,
      reportFormat: 'numeric' as const,
    };
    const existing = await Service.findOne({ businessId: ctx.businessId, name: new RegExp(`^${escapeRx(def.name)}$`, 'i') });
    if (existing) {
      // Fill a test that has no parameters yet; replace set-up ones only when asked. Never touch the price.
      if ((existing.parameters ?? []).length === 0 || input.overwrite) {
        existing.set(lab);
        await existing.save();
        updated += 1;
      } else {
        skipped += 1;
      }
      continue;
    }
    await Service.create({ businessId: ctx.businessId, name: def.name, category: 'lab', price: Math.round(item.price), ...lab });
    added += 1;
  }
  await writeAudit(ctx, { action: 'lab.import_tests', entity: 'Service', entityLabel: `${added} added, ${updated} updated`, newValue: input.tests });
  return { added, updated, skipped };
}

/**
 * Same as createOrdersForToken, for an IPD/ER admission (handover 6.7: tests go
 * to the same lab queue, marked with the ADM/ER number).
 */
export async function createOrdersForAdmission(
  ctx: ApiContext,
  adm: import('@/models/Admission').AdmissionDoc,
  label: string,
  session?: ClientSession,
): Promise<void> {
  const lines = adm.charges.filter((c) => c.kind === 'service' && c.serviceId && c.status === 'pending');
  if (lines.length === 0) return;
  const existing = await DiagnosticOrder.find({ businessId: ctx.businessId, 'source.id': adm._id }).select('source.lineId').session(session ?? null).lean();
  const done = new Set(existing.map((o) => String(o.source.lineId)));
  const todo = lines.filter((l) => !done.has(String(l._id)));
  if (todo.length === 0) return;
  const [services, patient] = await Promise.all([
    Service.find({ _id: { $in: todo.map((l) => l.serviceId!) }, businessId: ctx.businessId }).session(session ?? null).lean(),
    Patient.findById(adm.patientId).session(session ?? null).lean(),
  ]);
  const byId = new Map(services.map((s) => [String(s._id), s]));
  for (const line of todo) {
    const svc = byId.get(String(line.serviceId));
    if (!svc || (svc.category !== 'lab' && svc.category !== 'radiology')) continue;
    await DiagnosticOrder.create(
      [
        {
          businessId: ctx.businessId,
          branchId: adm.branchId,
          labNumber: await nextSequence(ctx.businessId, LAB_SEQ, { session }),
          source: { kind: 'admission', id: adm._id, lineId: line._id, label },
          patientId: adm.patientId,
          patientSnapshot: {
            name: patient?.name ?? adm.patientSnapshot.name,
            mrNumber: patient?.mrNumber ?? adm.patientSnapshot.mrNumber,
            age: patient?.age,
            ageUnit: patient?.ageUnit,
            gender: patient?.gender,
            guardian: adm.patientSnapshot.guardian,
          },
          serviceId: svc._id,
          testName: svc.name,
          category: svc.category,
          reportFormat: svc.category === 'radiology' ? 'narrative' : (svc.reportFormat ?? 'numeric'),
          orderedByDoctorId: adm.doctorId,
          priority: adm.kind === 'er' ? 'stat' : 'routine',
        },
      ],
      { session },
    );
  }
}
