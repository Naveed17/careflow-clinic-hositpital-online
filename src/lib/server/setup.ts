import 'server-only';
import mongoose from 'mongoose';
import { z } from 'zod';
import { zMobile } from '@/lib/pk';
import { ApiError, type ApiContext } from './api';
import { writeAudit } from './audit';
import { Department, GOVT_CARD_REGIONS } from '@/models/Department';
import { Doctor } from '@/models/Doctor';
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
  earningDoctorId: oid.optional(),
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
  requireSetupRole(ctx);
  const data = Object.fromEntries(Object.entries({ ...input, price: Math.round(input.price) }).filter(([, v]) => v !== undefined));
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
