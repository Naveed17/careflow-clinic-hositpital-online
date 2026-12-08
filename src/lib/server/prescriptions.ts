import 'server-only';
import mongoose from 'mongoose';
import { z } from 'zod';
import { ApiError, type ApiContext } from './api';
import { writeAudit } from './audit';
import { addCharge, loadToken, serializeTokens } from './opd';
import { Prescription } from '@/models/Prescription';
import { PrescriptionTemplate } from '@/models/PrescriptionTemplate';
import { Product } from '@/models/Product';
import { Patient } from '@/models/Patient';
import { Doctor } from '@/models/Doctor';
import { Token } from '@/models/Token';
import { Service } from '@/models/Service';
import { DiagnosticOrder } from '@/models/DiagnosticOrder';
import { Procedure } from '@/models/Procedure';
import { pkDate } from '@/lib/tz';
import { urduFor } from '@/lib/rx';

const oid = z.string().refine((v) => mongoose.isValidObjectId(v), 'invalid id');
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || undefined);

const medicine = z.object({
  name: z.string().trim().min(1).max(120),
  dosage: text(40),
  duration: text(40),
  instructions: text(80),
  urdu: text(160),
});

export const prescriptionInput = z.object({
  vitals: z
    .object({
      bp: text(20),
      pulse: z.coerce.number().min(0).max(300).optional(),
      temp: z.coerce.number().min(80).max(115).optional(),
      weight: z.coerce.number().min(0).max(400).optional(),
      height: z.coerce.number().min(0).max(250).optional(),
      spo2: z.coerce.number().min(0).max(100).optional(),
      sugar: z.coerce.number().min(0).max(1000).optional(),
    })
    .default({ bp: undefined }),
  complaint: text(1000),
  diagnosis: text(500),
  notes: text(2000),
  advice: text(1000),
  medicines: z.array(medicine).max(30).default([]),
  /** Service ids to order; new ones are added to the token bill. */
  testIds: z.array(oid).max(30).default([]),
  followUpDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .or(z.literal('').transform(() => undefined)),
  referral: text(200),
});

/** Which doctor the caller is. Owner/manager may act for any doctor (they pick one). */
export async function currentDoctorId(ctx: ApiContext, requested?: string | null): Promise<mongoose.Types.ObjectId | null> {
  if (ctx.user.role === 'doctor') {
    const me = await Doctor.findOne({ businessId: ctx.businessId, userId: ctx.user.id }).select('_id').lean();
    if (!me) throw new ApiError(400, 'Your login is not linked to a doctor record. Ask the owner (Users & Access).');
    return me._id;
  }
  if (requested && mongoose.isValidObjectId(requested)) return new mongoose.Types.ObjectId(requested);
  return null;
}

/** Today's queue for the doctor, with whether a prescription is written. */
export async function doctorQueue(ctx: ApiContext, doctorParam?: string | null, date?: string | null) {
  const doctorId = await currentDoctorId(ctx, doctorParam);
  if (!doctorId) return { doctorId: null, tokens: [] };
  const day = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : pkDate();
  const tokens = await Token.find({ businessId: ctx.businessId, branchId: ctx.branchId, date: day, doctorId, status: { $ne: 'cancelled' } })
    .sort({ tokenNumber: 1 })
    .lean();
  const written = await Prescription.find({ businessId: ctx.businessId, tokenId: { $in: tokens.map((t) => t._id) } }).select('tokenId').lean();
  const has = new Set(written.map((p) => String(p.tokenId)));
  const out = await serializeTokens(ctx, tokens);
  return { doctorId: String(doctorId), tokens: out.map((t) => ({ ...t, hasPrescription: has.has(String(t._id)) })) };
}

/** Everything the consultation screen needs for one token. */
export async function consultation(ctx: ApiContext, tokenId: string) {
  const token = await loadToken(ctx, tokenId);
  if (!token.doctorId) throw new ApiError(400, 'This token has no doctor.');
  const doctorId = await currentDoctorId(ctx, String(token.doctorId));
  if (ctx.user.role === 'doctor' && doctorId && !doctorId.equals(token.doctorId)) {
    throw new ApiError(403, 'This patient is in another doctor’s queue.');
  }
  const [patient, prescription, history, doctor, labs, otCases] = await Promise.all([
    Patient.findById(token.patientId).lean(),
    Prescription.findOne({ businessId: ctx.businessId, tokenId: token._id }).lean(),
    Prescription.find({ businessId: ctx.businessId, patientId: token.patientId, tokenId: { $ne: token._id } }).sort({ createdAt: -1 }).limit(5).lean(),
    Doctor.findById(token.doctorId).lean(),
    DiagnosticOrder.find({ businessId: ctx.businessId, patientId: token.patientId, status: 'ready' }).sort({ reportedAt: -1 }).limit(10).lean(),
    // Advised / booked OT for this patient (any doctor), so nobody advises it twice.
    Procedure.find({ businessId: ctx.businessId, patientId: token.patientId, status: { $in: ['requested', 'booked'] } }).sort({ createdAt: -1 }).limit(10).lean(),
  ]);
  const [tokenView] = await serializeTokens(ctx, [token]);
  return { token: tokenView, patient, prescription, history, doctor, labs, otCases };
}

export async function savePrescription(ctx: ApiContext, tokenId: string, input: z.infer<typeof prescriptionInput>) {
  const token = await loadToken(ctx, tokenId);
  if (token.status === 'cancelled') throw new ApiError(400, 'This token is cancelled.');
  if (!token.doctorId) throw new ApiError(400, 'This token has no doctor.');
  const doctorId = await currentDoctorId(ctx, String(token.doctorId));
  if (ctx.user.role === 'doctor' && doctorId && !doctorId.equals(token.doctorId)) {
    throw new ApiError(403, 'This patient is in another doctor’s queue.');
  }

  // Tests: add the ones not yet on the bill (unpaid → collected at the counter).
  const already = new Set(token.charges.filter((c) => c.serviceId).map((c) => String(c.serviceId)));
  const services = input.testIds.length
    ? await Service.find({ _id: { $in: input.testIds }, businessId: ctx.businessId, isActive: true }).select('name').lean()
    : [];
  for (const svc of services) {
    if (!already.has(String(svc._id))) {
      await addCharge(ctx, tokenId, { kind: 'service', serviceId: String(svc._id), discount: 0 });
    }
  }

  const medicines = input.medicines.map((m) => ({ ...m, urdu: m.urdu ?? (urduFor(m) || undefined) }));
  const data = {
    branchId: ctx.branchId,
    patientId: token.patientId,
    doctorId: token.doctorId,
    vitals: input.vitals,
    complaint: input.complaint,
    diagnosis: input.diagnosis,
    notes: input.notes,
    advice: input.advice,
    medicines,
    testsOrdered: services.map((s) => ({ serviceId: s._id, name: s.name })),
    followUpDate: input.followUpDate,
    referral: input.referral,
    updatedBy: ctx.user.id,
  };
  const saved = await Prescription.findOneAndUpdate(
    { businessId: ctx.businessId, tokenId: token._id },
    { $set: data, $setOnInsert: { businessId: ctx.businessId, tokenId: token._id } },
    { upsert: true, new: true },
  ).lean();

  // Vitals also live on the token (counter and nurse see them).
  await Token.updateOne({ _id: token._id }, { $set: { vitals: { ...(token.vitals ?? {}), ...input.vitals } } });
  await writeAudit(ctx, {
    action: 'prescription.save',
    entity: 'Prescription',
    entityId: String(saved?._id),
    entityLabel: `${token.patientSnapshot.name} · token #${token.tokenNumber}`,
  });
  return saved;
}

/* ── Templates ───────────────────────────────────────────── */

export const templateInput = z.object({
  doctorId: oid.optional(),
  name: z.string().trim().min(2).max(60),
  diagnosis: text(500),
  advice: text(1000),
  medicines: z.array(medicine).min(1).max(30),
});

/**
 * Every medicine in the pharmacy list, for the prescription name picker.
 * Stock is ignored on purpose: the doctor prescribes, the patient may buy outside.
 */
export async function listMedicineNames(ctx: ApiContext) {
  const rows = await Product.find({ businessId: ctx.businessId, isDeleted: false }).select('name genericName form urduName').sort({ name: 1 }).lean();
  return rows.map((r) => ({ name: r.name, genericName: r.genericName ?? '', form: r.form, urduName: r.urduName ?? '' }));
}

export async function listTemplates(ctx: ApiContext, doctorParam?: string | null) {
  const doctorId = await currentDoctorId(ctx, doctorParam);
  if (!doctorId) return [];
  return PrescriptionTemplate.find({ businessId: ctx.businessId, doctorId }).sort({ name: 1 }).lean();
}

export async function saveTemplate(ctx: ApiContext, input: z.infer<typeof templateInput>) {
  const doctorId = await currentDoctorId(ctx, input.doctorId);
  if (!doctorId) throw new ApiError(400, 'Pick a doctor.');
  return PrescriptionTemplate.findOneAndUpdate(
    { businessId: ctx.businessId, doctorId, name: input.name },
    { $set: { diagnosis: input.diagnosis, advice: input.advice, medicines: input.medicines } },
    { upsert: true, new: true },
  ).lean();
}

export async function deleteTemplate(ctx: ApiContext, id: string) {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid template.');
  const t = await PrescriptionTemplate.findOne({ _id: id, businessId: ctx.businessId }).lean();
  if (!t) throw new ApiError(404, 'Template not found.');
  const me = await currentDoctorId(ctx, String(t.doctorId));
  if (ctx.user.role === 'doctor' && me && !me.equals(t.doctorId)) throw new ApiError(403, 'Not your template.');
  await PrescriptionTemplate.deleteOne({ _id: t._id });
  return { ok: true };
}
