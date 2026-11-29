import 'server-only';
import mongoose from 'mongoose';
import { z } from 'zod';
import { ApiError, type ApiContext } from './api';
import { writeAudit } from './audit';
import { Appointment, type AppointmentDoc } from '@/models/Appointment';
import { Doctor, type DoctorDoc } from '@/models/Doctor';
import { Patient } from '@/models/Patient';
import { Token } from '@/models/Token';
import { pkDate } from '@/lib/tz';

const oid = z.string().refine((v) => mongoose.isValidObjectId(v), 'invalid id');
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'use YYYY-MM-DD');
const timeStr = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'use HH:MM');

export const SLOT_MINUTES = 15;
const OPEN_STATUSES = ['scheduled', 'confirmed', 'checked_in'] as const;

export const bookSchema = z.object({
  patientId: oid,
  doctorId: oid,
  date: dateStr,
  time: timeStr,
  durationMin: z.coerce.number().int().min(5).max(240).default(SLOT_MINUTES),
  reason: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(500).optional(),
  /** Book outside the doctor's weekly timings (owner/manager/receptionist decision). */
  outsideSchedule: z.boolean().default(false),
});

export const rescheduleSchema = bookSchema.omit({ patientId: true });

export const statusSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('confirmed') }),
  z.object({ status: z.literal('no_show') }),
  z.object({ status: z.literal('scheduled') }),
  z.object({ status: z.literal('cancelled'), reason: z.string().trim().min(3, 'write a reason').max(200) }),
  /** Arrived: link the token issued at the counter. */
  z.object({ status: z.literal('checked_in'), tokenId: oid }),
]);

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** 0 = Sunday, for a Pakistan calendar date. */
export function dayOfWeek(date: string): number {
  return new Date(`${date}T12:00:00+05:00`).getUTCDay();
}

function withinSchedule(doctor: Pick<DoctorDoc, 'schedule'>, date: string, time: string, duration: number): boolean {
  const dow = dayOfWeek(date);
  const start = toMin(time);
  return doctor.schedule.some((s) => s.dayOfWeek === dow && start >= toMin(s.startTime) && start + duration <= toMin(s.endTime));
}

async function loadDoctor(ctx: ApiContext, doctorId: string) {
  const doctor = await Doctor.findOne({ _id: doctorId, businessId: ctx.businessId, isActive: true }).lean();
  if (!doctor) throw new ApiError(404, 'Doctor not found or inactive.');
  if (doctor.branchIds.length > 0 && !doctor.branchIds.some((b) => b.equals(ctx.branchId))) {
    throw new ApiError(400, 'This doctor does not sit in this branch.');
  }
  return doctor;
}

/** Same doctor, same day, overlapping time → refuse. Also one open booking per patient per doctor per day. */
async function checkClash(
  ctx: ApiContext,
  input: { doctorId: string; patientId: string; date: string; time: string; durationMin: number },
  excludeId?: mongoose.Types.ObjectId,
) {
  const sameDay = await Appointment.find({
    businessId: ctx.businessId,
    branchId: ctx.branchId,
    doctorId: input.doctorId,
    date: input.date,
    status: { $in: OPEN_STATUSES },
    ...(excludeId ? { _id: { $ne: excludeId } } : {}),
  }).lean();
  const start = toMin(input.time);
  const end = start + input.durationMin;
  const clash = sameDay.find((a) => {
    const s = toMin(a.time);
    return start < s + a.durationMin && s < end;
  });
  if (clash) throw new ApiError(409, `${clash.time} is already booked for ${clash.patientSnapshot.name}. Pick another time.`);
  const twice = sameDay.find((a) => String(a.patientId) === input.patientId);
  if (twice) throw new ApiError(409, `This patient is already booked with this doctor at ${twice.time} that day.`);
}

export async function bookAppointment(ctx: ApiContext, input: z.infer<typeof bookSchema>) {
  if (input.date < pkDate()) throw new ApiError(400, 'That date has passed.');
  const [doctor, patient] = await Promise.all([
    loadDoctor(ctx, input.doctorId),
    Patient.findOne({ _id: input.patientId, businessId: ctx.businessId, isDeleted: false }).lean(),
  ]);
  if (!patient) throw new ApiError(404, 'Patient not found.');
  if (!input.outsideSchedule && !withinSchedule(doctor, input.date, input.time, input.durationMin)) {
    throw new ApiError(400, `${doctor.name} does not sit at ${input.time} on that day. Tick "outside timings" to book anyway.`);
  }
  await checkClash(ctx, input);
  const appt = await Appointment.create({
    businessId: ctx.businessId,
    branchId: ctx.branchId,
    patientId: patient._id,
    patientSnapshot: { name: patient.name, mrNumber: patient.mrNumber, phone: patient.phone },
    doctorId: doctor._id,
    date: input.date,
    time: input.time,
    durationMin: input.durationMin,
    reason: input.reason,
    notes: input.notes,
    createdBy: ctx.user.id,
  });
  await writeAudit(ctx, {
    action: 'appointment.book',
    entity: 'Appointment',
    entityId: String(appt._id),
    entityLabel: `${patient.name} · ${doctor.name} · ${input.date} ${input.time}`,
  });
  return appt;
}

async function loadAppointment(ctx: ApiContext, id: string) {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid appointment.');
  const appt = await Appointment.findOne({ _id: id, businessId: ctx.businessId, branchId: ctx.branchId });
  if (!appt) throw new ApiError(404, 'Appointment not found.');
  return appt;
}

export async function rescheduleAppointment(ctx: ApiContext, id: string, input: z.infer<typeof rescheduleSchema>) {
  const appt = await loadAppointment(ctx, id);
  if (!['scheduled', 'confirmed'].includes(appt.status)) throw new ApiError(400, 'Only upcoming appointments can be changed.');
  if (input.date < pkDate()) throw new ApiError(400, 'That date has passed.');
  const doctor = await loadDoctor(ctx, input.doctorId);
  if (!input.outsideSchedule && !withinSchedule(doctor, input.date, input.time, input.durationMin)) {
    throw new ApiError(400, `${doctor.name} does not sit at ${input.time} on that day. Tick "outside timings" to book anyway.`);
  }
  await checkClash(ctx, { ...input, patientId: String(appt.patientId) }, appt._id);
  const before = { doctorId: String(appt.doctorId), date: appt.date, time: appt.time };
  appt.doctorId = doctor._id;
  appt.date = input.date;
  appt.time = input.time;
  appt.durationMin = input.durationMin;
  appt.reason = input.reason;
  appt.notes = input.notes;
  await appt.save();
  await writeAudit(ctx, {
    action: 'appointment.reschedule',
    entity: 'Appointment',
    entityId: String(appt._id),
    entityLabel: appt.patientSnapshot.name,
    oldValue: before,
    newValue: { doctorId: input.doctorId, date: input.date, time: input.time },
  });
  return appt;
}

export async function setAppointmentStatus(ctx: ApiContext, id: string, input: z.infer<typeof statusSchema>) {
  const appt = await loadAppointment(ctx, id);
  if (appt.status === 'completed' || appt.status === 'cancelled') throw new ApiError(400, `This appointment is already ${appt.status}.`);
  if (input.status === 'checked_in') {
    const token = await Token.findOne({ _id: input.tokenId, businessId: ctx.businessId, branchId: ctx.branchId }).lean();
    if (!token || !token.patientId.equals(appt.patientId)) throw new ApiError(400, 'That token is not for this patient.');
    appt.tokenId = token._id;
  }
  if (input.status === 'cancelled') appt.cancelReason = input.reason;
  const before = appt.status;
  appt.status = input.status;
  await appt.save();
  if (input.status === 'cancelled' || input.status === 'no_show') {
    await writeAudit(ctx, {
      action: `appointment.${input.status}`,
      entity: 'Appointment',
      entityId: String(appt._id),
      entityLabel: `${appt.patientSnapshot.name} · ${appt.date} ${appt.time}`,
      oldValue: before,
      reason: input.status === 'cancelled' ? input.reason : undefined,
    });
  }
  return appt;
}

/** Free and booked slots of one doctor on one day (from the weekly timings). */
export async function doctorSlots(ctx: ApiContext, doctorId: string, date: string) {
  const doctor = await loadDoctor(ctx, doctorId);
  const dow = dayOfWeek(date);
  const blocks = doctor.schedule.filter((s) => s.dayOfWeek === dow);
  const booked = await Appointment.find({
    businessId: ctx.businessId,
    branchId: ctx.branchId,
    doctorId: doctor._id,
    date,
    status: { $in: OPEN_STATUSES },
  })
    .select('time durationMin patientSnapshot.name')
    .lean();
  const now = pkDate() === date ? toMin(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date())) : -1;
  const slots: { time: string; free: boolean; past: boolean; patient?: string }[] = [];
  for (const b of blocks) {
    for (let m = toMin(b.startTime); m + SLOT_MINUTES <= toMin(b.endTime); m += SLOT_MINUTES) {
      const hit = booked.find((a) => m < toMin(a.time) + a.durationMin && toMin(a.time) < m + SLOT_MINUTES);
      slots.push({ time: toTime(m), free: !hit, past: m < now, patient: hit?.patientSnapshot.name });
    }
  }
  return { doctorId: String(doctor._id), date, sits: blocks.length > 0, slots };
}

export async function listAppointments(ctx: ApiContext, from: string, to: string, doctorId?: string | null) {
  const filter: Record<string, unknown> = { businessId: ctx.businessId, branchId: ctx.branchId, date: { $gte: from, $lte: to } };
  if (doctorId && doctorId !== 'ALL' && mongoose.isValidObjectId(doctorId)) filter.doctorId = doctorId;
  if (ctx.user.role === 'doctor') {
    const me = await Doctor.findOne({ businessId: ctx.businessId, userId: ctx.user.id }).select('_id').lean();
    if (me) filter.doctorId = me._id;
  }
  const rows = await Appointment.find(filter).sort({ date: 1, time: 1 }).lean<AppointmentDoc[]>();
  const doctors = await Doctor.find({ _id: { $in: [...new Set(rows.map((r) => String(r.doctorId)))] } }).select('name room').lean();
  const names = new Map(doctors.map((d) => [String(d._id), d.name]));
  return rows.map((r) => ({ ...r, doctorName: names.get(String(r.doctorId)) ?? '' }));
}
