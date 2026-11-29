import 'server-only';
import mongoose from 'mongoose';
import { z } from 'zod';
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
  if (!v) return undefined;
  let d = v.replace(/\D/g, '');
  if (d.startsWith('92') && d.length === 12) d = `0${d.slice(2)}`;
  return d || undefined;
}

export const patientInputSchema = z.object({
  name: z.string().trim().min(2, 'enter the name').max(80),
  guardianRelation: z.enum(GUARDIAN_RELATIONS).optional(),
  guardianName: optionalText(80),
  gender: z.enum(['male', 'female', 'other']).optional(),
  age: z.coerce.number().int().min(0).max(150).optional(),
  ageUnit: z.enum(['years', 'months', 'days']).default('years'),
  dob: z.coerce.date().optional(),
  phone: optionalText(20).transform(normalizePhone),
  whatsapp: optionalText(20).transform(normalizePhone),
  cnic: optionalText(15).transform((v) => (v ? v.replace(/\D/g, '') : undefined)),
  address: optionalText(200),
  city: optionalText(60),
  bloodGroup: optionalText(5),
  allergies: optionalText(300),
  chronicConditions: optionalText(300),
  emergencyName: optionalText(80),
  emergencyPhone: optionalText(20).transform(normalizePhone),
  notes: optionalText(500),
});
export type PatientInput = z.infer<typeof patientInputSchema>;

function toFields(input: PatientInput) {
  if (input.cnic && input.cnic.length !== 13) throw new ApiError(400, 'CNIC must have 13 digits.');
  if (input.phone && !/^0\d{9,10}$/.test(input.phone)) throw new ApiError(400, 'Phone number looks wrong (use 03XXXXXXXXX).');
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
  const requirePhone = ctx.business.settings?.requirePatientPhone !== false;
  if (requirePhone && !input.phone) throw new ApiError(400, 'Phone number is required.');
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
