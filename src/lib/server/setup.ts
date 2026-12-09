import 'server-only';
import mongoose from 'mongoose';
import { z } from 'zod';
import { zMobile } from '@/lib/pk';
import { ApiError, type ApiContext } from './api';
import { writeAudit } from './audit';
import { Department, GOVT_CARD_REGIONS } from '@/models/Department';
import { Doctor } from '@/models/Doctor';
import { ensureXrayProfile } from './xrayProfile';
import { looksLikeXray } from '@/lib/opd';
import { Service, SERVICE_CATEGORIES } from '@/models/Service';
import { COMMISSION_CATEGORIES } from '@/lib/commission';

const oid = z.string().refine((v) => mongoose.isValidObjectId(v), 'invalid id');
const opt = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

/** Who may change departments, doctors and services. */
export function requireSetupRole(ctx: ApiContext): void {
  if (!['owner', 'manager', 'super_admin'].includes(ctx.user.role)) {
    throw new ApiError(403, 'Only the owner or manager can change this.');
  }
}

function duplicate(err: unknown, what: string): never {
  if ((err as { code?: number })?.code === 11000) throw new ApiError(409, `${what} with this name already exists.`);
  throw err;
}

/* ── Departments ─────────────────────────────────────────── */

export const departmentSchema = z.object({
  name: z.string().trim().min(2).max(60),
  govtCardEnabled: z.boolean().default(false),
  govtCardRegions: z.array(z.enum(GOVT_CARD_REGIONS)).default([]),
  isActive: z.boolean().default(true),
});

export async function saveDepartment(ctx: ApiContext, input: z.infer<typeof departmentSchema>, id?: string) {
  requireSetupRole(ctx);
  const data = {
    name: input.name,
    govtCard: { enabled: input.govtCardEnabled, regions: input.govtCardRegions },
    isActive: input.isActive,
  };
  try {
    const doc = id
      ? await Department.findOneAndUpdate({ _id: id, businessId: ctx.businessId }, data, { new: true })
      : await Department.create({ businessId: ctx.businessId, ...data });
    if (!doc) throw new ApiError(404, 'Department not found.');
    await writeAudit(ctx, { action: id ? 'department.update' : 'department.create', entity: 'Department', entityId: String(doc._id), entityLabel: doc.name, newValue: data });
    return doc;
  } catch (err) {
    return duplicate(err, 'A department');
  }
}

/* ── Doctors ─────────────────────────────────────────────── */

const timeRx = /^([01]\d|2[0-3]):[0-5]\d$/;
export const doctorSchema = z.object({
  name: z.string().trim().min(2).max(80),
  departmentId: oid.optional(),
  specialization: opt(80),
  qualification: opt(120),
  pmdcNumber: opt(30),
  phone: zMobile,
  room: opt(30),
  consultationFee: z.coerce.number().min(0).max(1_000_000),
  isOwner: z.boolean().default(false),
  shareOnly: z.boolean().default(false),
  shareDept: z.enum(['xray', 'lab']).optional(),
  userId: oid.optional(),
  schedule: z
    .array(z.object({ dayOfWeek: z.number().int().min(0).max(6), startTime: z.string().regex(timeRx), endTime: z.string().regex(timeRx) }))
    .max(14)
    .default([]),
  commission: z
    .partialRecord(
      z.enum(COMMISSION_CATEGORIES),
      z
        .object({ type: z.enum(['percent', 'fixed']), value: z.coerce.number().min(0).max(1_000_000) })
        .refine((r) => r.type === 'fixed' || r.value <= 100, 'percent must be 0–100'),
    )
    .optional(),
  /** Tests the doctor performs himself, with his share on each (ECG 30%, Echo 50%…). */
  testShares: z
    .array(
      z
        .object({ serviceId: oid, type: z.enum(['percent', 'fixed']), value: z.coerce.number().min(0).max(1_000_000) })
        .refine((r) => r.type === 'fixed' || r.value <= 100, 'percent must be 0–100'),
    )
    .max(60)
    .optional(),
  isActive: z.boolean().default(true),
});

export async function saveDoctor(ctx: ApiContext, input: z.infer<typeof doctorSchema>, id?: string) {
  requireSetupRole(ctx);
  if (input.departmentId && !(await Department.exists({ _id: input.departmentId, businessId: ctx.businessId }))) {
    throw new ApiError(400, 'Department not found.');
  }
  const data = { ...input, consultationFee: Math.round(input.consultationFee) };
  const before = id ? await Doctor.findOne({ _id: id, businessId: ctx.businessId }).lean() : null;
  if (id && !before) throw new ApiError(404, 'Doctor not found.');
  const doc = id
    ? await Doctor.findOneAndUpdate({ _id: id, businessId: ctx.businessId }, data, { new: true })
    : await Doctor.create({ businessId: ctx.businessId, ...data });
  if (!doc) throw new ApiError(404, 'Doctor not found.');
  // One login ↔ one profile: linking a login here unlinks it from any other record.
  if (input.userId) await Doctor.updateMany({ businessId: ctx.businessId, userId: input.userId, _id: { $ne: doc._id } }, { $unset: { userId: 1 } });
  await writeAudit(ctx, {
    action: id ? 'doctor.update' : 'doctor.create',
    entity: 'Doctor',
    entityId: String(doc._id),
    entityLabel: doc.name,
    oldValue: before ? { fee: before.consultationFee, isActive: before.isActive, commission: before.commission } : undefined,
    newValue: { fee: doc.consultationFee, isActive: doc.isActive, commission: doc.commission },
  });
  return doc;
}

/* ── Services ────────────────────────────────────────────── */

export const serviceSchema = z.object({
  name: z.string().trim().min(2).max(80),
  shortName: opt(20),
  category: z.enum(SERVICE_CATEGORIES).default('other'),
  departmentId: oid.optional(),
  price: z.coerce.number().min(0).max(1_000_000),
  /** null clears it (no one earns a share on this test). */
  earningDoctorId: oid.nullable().optional(),
  /** This test's own share for the performer; null clears it (their Diagnostics rate applies). */
  share: z
    .object({ type: z.enum(['percent', 'fixed']), value: z.coerce.number().min(0).max(1_000_000) })
    .refine((r) => r.type === 'fixed' || r.value <= 100, 'percent must be 0–100')
    .nullable()
    .optional(),
  // Lab fields are optional: a save that leaves them out keeps what is stored.
  reportFormat: z.enum(['numeric', 'narrative']).optional(),
  specimen: opt(80),
  method: z.string().trim().max(120).optional(),
  reportNote: z.string().trim().max(3000).optional(),
  narrativeType: z.enum(['xray', 'echo', 'ecg', 'usg', 'ctg', 'other']).optional(),
  turnaroundHours: z.coerce.number().min(0).max(720).optional(),
  inHouse: z.boolean().optional(),
  parameters: z
    .array(
      z.object({
        key: z.string().trim().min(1).max(40),
        name: z.string().trim().min(1).max(80),
        unit: opt(30),
        input: z.enum(['number', 'text', 'heading']).default('number'),
        normalText: opt(60),
        rangeLabel: z.string().trim().max(400).optional(),
        options: z.array(z.string().trim().min(1).max(40)).max(30).optional(),
        bands: z
          .array(
            z.object({
              label: z.string().trim().max(60).optional(),
              gender: z.enum(['', 'male', 'female']).default(''),
              ageFrom: z.number().min(0).nullable().optional(),
              ageTo: z.number().min(0).nullable().optional(),
              ageUnit: z.enum(['days', 'months', 'years']).default('years'),
              low: z.number().nullable().optional(),
              high: z.number().nullable().optional(),
            }),
          )
          .max(12)
          .optional(),
        ranges: z
          .object(
            Object.fromEntries(
              ['all', 'male', 'female', 'child'].map((k) => [
                k,
                z.object({ low: z.number().nullable().optional(), high: z.number().nullable().optional() }).optional(),
              ]),
            ),
          )
          .default({}),
        critical: z.object({ low: z.number().nullable().optional(), high: z.number().nullable().optional() }).optional(),
      }),
    )
    .max(80)
    .optional(),
  isActive: z.boolean().default(true),
});

export async function saveService(ctx: ApiContext, input: z.infer<typeof serviceSchema>, id?: string) {
  let raw: Record<string, unknown> = { ...input, price: Math.round(input.price) };
  if (ctx.user.role === 'radiology_tech') {
    // X-Ray technician may add / edit X-Ray tests only, and never decides who earns the share.
    if (input.category !== 'radiology') throw new ApiError(403, 'You can only add X-Ray tests.');
    delete raw.share; // the share rate stays with the owner / manager
    if (id) {
      // X-Ray tests, or an X-Ray saved under another type in OPD Setup (moving it to X-Ray avoids a duplicate).
      const cur = await Service.findOne({ _id: id, businessId: ctx.businessId }).select('category name earningDoctorId').lean();
      if (!cur || (cur.category !== 'radiology' && !looksLikeXray(cur.name))) throw new ApiError(403, 'You can only edit X-Ray tests.');
      delete raw.earningDoctorId;
      if (!cur.earningDoctorId) raw.earningDoctorId = (await ensureXrayProfile(ctx)) ?? undefined;
    } else {
      // A new test: the share goes to the technician's own X-Ray profile (the rate is set by the owner).
      raw = { ...raw, earningDoctorId: (await ensureXrayProfile(ctx)) ?? undefined };
    }
  } else {
    requireSetupRole(ctx);
  }
  const data = Object.fromEntries(Object.entries(raw).filter(([, v]) => v !== undefined));
  // One test, one record: same name in any type / letter case is refused with where it already is.
  const same = await Service.findOne({
    businessId: ctx.businessId,
    name: { $regex: `^${input.name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
    ...(id ? { _id: { $ne: id } } : {}),
  })
    .select('name category')
    .lean();
  if (same) {
    throw new ApiError(
      409,
      same.category === 'radiology'
        ? `"${same.name}" is already in X-Ray tests. Edit that one instead of adding it again.`
        : `"${same.name}" already exists in OPD Setup → Tests & services (type: ${same.category}). Use it instead of adding it again.`,
    );
  }
  try {
    const doc = id
      ? await Service.findOneAndUpdate({ _id: id, businessId: ctx.businessId }, data, { new: true })
      : await Service.create({ businessId: ctx.businessId, ...data });
    if (!doc) throw new ApiError(404, 'Service not found.');
    await writeAudit(ctx, { action: id ? 'service.update' : 'service.create', entity: 'Service', entityId: String(doc._id), entityLabel: doc.name, newValue: { price: doc.price, ...(input.parameters ? { parameters: input.parameters } : {}) } });
    return doc;
  } catch (err) {
    return duplicate(err, 'A test/service');
  }
}

/* ── Department share in one go (Lab staff on every lab test) ─────────── */

export const assignShareSchema = z.object({
  category: z.enum(['lab', 'radiology']),
  /** null = take the share off these tests. */
  doctorId: oid.nullable(),
  /** true = only tests nobody earns on yet (leaves doctors' own tests alone). */
  onlyUnassigned: z.boolean().default(true),
  /** With doctorId null: only take the share off this person's tests. */
  fromDoctorId: oid.optional(),
});

/** Give (or remove) the performer's share on every test of a department. */
export async function assignDepartmentShare(ctx: ApiContext, input: z.infer<typeof assignShareSchema>) {
  requireSetupRole(ctx);
  let name = 'nobody';
  if (input.doctorId) {
    const d = await Doctor.findOne({ _id: input.doctorId, businessId: ctx.businessId }).select('name').lean();
    if (!d) throw new ApiError(404, 'Staff profile not found.');
    name = d.name;
  }
  const filter: Record<string, unknown> = { businessId: ctx.businessId, category: input.category };
  if (input.doctorId && input.onlyUnassigned) filter.earningDoctorId = null;
  if (!input.doctorId) filter.earningDoctorId = input.fromDoctorId ? new mongoose.Types.ObjectId(input.fromDoctorId) : { $ne: null };
  const res = await Service.updateMany(filter, input.doctorId ? { $set: { earningDoctorId: input.doctorId } } : { $unset: { earningDoctorId: 1, share: 1 } });
  await writeAudit(ctx, {
    action: 'service.assign_share',
    entity: 'Service',
    entityLabel: `${input.category === 'lab' ? 'Lab' : 'X-Ray'} tests → ${name}`,
    newValue: { tests: res.modifiedCount, onlyUnassigned: input.onlyUnassigned },
  });
  return { updated: res.modifiedCount };
}
