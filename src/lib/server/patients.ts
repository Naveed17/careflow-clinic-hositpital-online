import 'server-only';
import mongoose from 'mongoose';
import { z } from 'zod';
import { zMobile, zCnic, normalizePkPhone } from '@/lib/pk';
import { ApiError, type ApiContext } from './api';
import { nextSequence, SEQ } from './sequence';
import { writeAudit } from './audit';
import { Patient, GUARDIAN_RELATIONS, type PatientDoc } from '@/models/Patient';
import { patientDisplayName } from '@/lib/opd';

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

/** Pakistani mobile: keep digits, 03XXXXXXXXX. */
export function normalizePhone(v: string | undefined): string | undefined {
  return normalizePkPhone(v) || undefined;
}

export const patientInputSchema = z.object({
  name: z.string().trim().min(2, 'enter the name').max(80),
  guardianRelation: z.enum(GUARDIAN_RELATIONS).optional(),
  guardianName: optionalText(80),
  gender: z.enum(['male', 'female', 'other']).optional(),
  age: z.coerce.number().int().min(0).max(150).optional(),
  ageUnit: z.enum(['years', 'months', 'days']).default('years'),
  dob: z.coerce.date().optional(),
  phone: zMobile,
  whatsapp: zMobile,
  cnic: zCnic,
  address: optionalText(200),
  city: optionalText(60),
  bloodGroup: optionalText(5),
  allergies: optionalText(300),
  chronicConditions: optionalText(300),
  emergencyName: optionalText(80),
  emergencyPhone: zMobile,
  notes: optionalText(500),
});
export type PatientInput = z.infer<typeof patientInputSchema>;

function toFields(input: PatientInput) {
  return {
    name: input.name,
    guardianRelation: input.guardianRelation,
    guardianName: input.guardianName,
    gender: input.gender,
    age: input.age,
    ageUnit: input.ageUnit,
    dob: input.dob,
    phone: input.phone,
    whatsapp: input.whatsapp,
    cnic: input.cnic,
    address: input.address,
    city: input.city,
    bloodGroup: input.bloodGroup,
    medical: { allergies: input.allergies, chronicConditions: input.chronicConditions },
    emergencyContact: { name: input.emergencyName, phone: input.emergencyPhone },
    notes: input.notes,
  };
}

export async function createPatient(ctx: ApiContext, input: PatientInput) {
  // Required for every new patient: name (schema), gender, age, mobile and address.
  if (!input.gender) throw new ApiError(400, 'Gender is required.');
  if (input.age === undefined) throw new ApiError(400, 'Age is required.');
  if (!input.phone) throw new ApiError(400, 'Mobile number is required.');
  if (!input.address) throw new ApiError(400, 'Address is required.');
  const mrNumber = await nextSequence(ctx.businessId, SEQ.mr, { start: ctx.business.settings?.mrNumberStart ?? 1 });
  const patient = await Patient.create({
    businessId: ctx.businessId,
    mrNumber,
    ...toFields(input),
    credit: { currentBalance: 0 },
    createdBy: ctx.user.id,
  });
  await writeAudit(ctx, {
    action: 'patient.create',
    entity: 'Patient',
    entityId: String(patient._id),
    entityLabel: `MR ${mrNumber} · ${patientDisplayName(patient)}`,
  });
  return patient;
}

export async function updatePatient(ctx: ApiContext, id: string, input: PatientInput) {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid patient.');
  const patient = await Patient.findOne({ _id: id, businessId: ctx.businessId, isDeleted: false });
  if (!patient) throw new ApiError(404, 'Patient not found.');
  const old = patient.toObject();
  patient.set(toFields(input));
  await patient.save();
  await writeAudit(ctx, {
    action: 'patient.update',
    entity: 'Patient',
    entityId: String(patient._id),
    entityLabel: `MR ${patient.mrNumber} · ${patientDisplayName(patient)}`,
    oldValue: { name: old.name, phone: old.phone, cnic: old.cnic },
    newValue: { name: patient.name, phone: patient.phone, cnic: patient.cnic },
  });
  return patient;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Search by MR number, phone (lists the whole family on that number), CNIC,
 * name or guardian name. Used by the counter's duplicate check (handover 6.1).
 */
export async function searchPatients(ctx: ApiContext, q: string, limit = 20): Promise<PatientDoc[]> {
  const query = q.trim();
  const base = { businessId: ctx.businessId, isDeleted: false };
  if (!query) return Patient.find(base).sort({ updatedAt: -1 }).limit(limit).lean();

  const digits = query.replace(/\D/g, '');
  const or: Record<string, unknown>[] = [];
  if (/^\d+$/.test(query) && query.length <= 8) or.push({ mrNumber: Number(query) });
  if (digits.length >= 4) {
    const phone = normalizePhone(digits) ?? digits;
    or.push({ phone: { $regex: escapeRegex(phone.length >= 10 ? phone : digits) } });
    or.push({ whatsapp: { $regex: escapeRegex(digits) } });
    if (digits.length >= 5) or.push({ cnic: { $regex: `^${escapeRegex(digits)}` } });
  }
  if (/[a-z]/i.test(query)) {
    const rx = { $regex: escapeRegex(query), $options: 'i' };
    or.push({ name: rx }, { guardianName: rx });
  }
  if (or.length === 0) return [];
  return Patient.find({ ...base, $or: or }).sort({ updatedAt: -1 }).limit(limit).lean();
}

/**
 * Addresses already used by this business's patients, most used first, for the address
 * picker. Same place typed with different case ("Bhera" / "bhera") shows once.
 */
export async function addressSuggestions(ctx: ApiContext, q: string, limit = 20): Promise<string[]> {
  const match: Record<string, unknown> = { businessId: ctx.businessId, isDeleted: false, address: { $nin: [null, ''] } };
  const term = q.trim();
  if (term) match.address = { $regex: escapeRegex(term), $options: 'i' };
  const rows = await Patient.aggregate<{ _id: string; address: string; count: number }>([
    { $match: match },
    { $group: { _id: { $toLower: { $trim: { input: '$address' } } }, address: { $first: { $trim: { input: '$address' } } }, count: { $sum: 1 } } },
    { $sort: { count: -1, address: 1 } },
    { $limit: limit },
  ]);
  return rows.map((r) => r.address);
}
