import 'server-only';
import mongoose from 'mongoose';
import { ApiError, type ApiContext } from './api';
import { admissionLabel } from './ipd';
import { formatRs } from '@/lib/money';
import { padToken } from '@/lib/opd';
import { Admission } from '@/models/Admission';
import { Appointment } from '@/models/Appointment';
import { CashTransaction } from '@/models/CashTransaction';
import { DiagnosticOrder } from '@/models/DiagnosticOrder';
import { Doctor } from '@/models/Doctor';
import { Patient } from '@/models/Patient';
import { Prescription } from '@/models/Prescription';
import { Procedure } from '@/models/Procedure';
import { Sale } from '@/models/Sale';
import { Token } from '@/models/Token';

export type TimelineKind = 'opd' | 'admit' | 'discharge' | 'lab' | 'rx' | 'pharmacy' | 'appointment' | 'ot' | 'khata';

export interface TimelineEvent {
  at: Date;
  kind: TimelineKind;
  title: string;
  detail?: string;
  /** Link inside the app, when the user can open it. */
  href?: string;
  alert?: boolean;
}

/**
 * Patient 360 (handover phase 10): everything that happened to one patient, in
 * every branch of this business, newest first. Each source is shown only to
 * users with that screen.
 */
export async function patientTimeline(ctx: ApiContext, patientId: string): Promise<{ events: TimelineEvent[]; counts: Record<TimelineKind, number> }> {
  if (!mongoose.isValidObjectId(patientId)) throw new ApiError(400, 'Invalid patient.');
  const patient = await Patient.findOne({ _id: patientId, businessId: ctx.businessId, isDeleted: false }).select('_id').lean();
  if (!patient) throw new ApiError(404, 'Patient not found.');
  const has = (m: string) => ctx.session.modules.includes(m as never);
  const q = { businessId: ctx.businessId, patientId: patient._id };
  const LIMIT = 100;

  const [tokens, admissions, orders, rxs, sales, appts, procs, khata] = await Promise.all([
    Token.find(q).sort({ createdAt: -1 }).limit(LIMIT).select('tokenNumber date doctorId status charges.label createdAt type').lean(),
    has('admissions') || has('emergency') ? Admission.find(q).sort({ admittedAt: -1 }).limit(LIMIT).select('kind admissionNumber erNumber admittedAt complaint diagnosis status discharge stays').lean() : [],
    has('lab') || has('admissions') || has('doctor_panel') ? DiagnosticOrder.find({ ...q, status: 'ready' }).sort({ reportedAt: -1 }).limit(LIMIT).select('labNumber testName reportedAt results impression').lean() : [],
    Prescription.find(q).sort({ createdAt: -1 }).limit(LIMIT).select('doctorId diagnosis medicines.name createdAt').lean(),
    has('pharmacy') ? Sale.find({ businessId: ctx.businessId, customerId: patient._id }).sort({ createdAt: -1 }).limit(LIMIT).select('invoiceNumber type grandTotal items.name createdAt admissionId').lean() : [],
    has('appointments') ? Appointment.find(q).sort({ date: -1 }).limit(LIMIT).select('date time doctorId status').lean() : [],
    has('ot') || has('admissions') ? Procedure.find(q).sort({ scheduledAt: -1 }).limit(LIMIT).select('name scheduledAt status admissionId createdAt').lean() : [],
    ctx.session.sessionUser.permissions.canViewReports
      ? CashTransaction.find({ ...q, method: 'credit' }).sort({ at: -1 }).limit(LIMIT).select('direction amount at kind').lean()
      : [],
  ]);
  const doctorIds = [...tokens.map((t) => t.doctorId), ...rxs.map((r) => r.doctorId), ...appts.map((a) => a.doctorId)].filter(Boolean) as mongoose.Types.ObjectId[];
  const doctors = new Map((await Doctor.find({ _id: { $in: doctorIds } }).select('name').lean()).map((d) => [String(d._id), d.name]));
  const dn = (id: unknown) => (id ? (doctors.get(String(id)) ?? 'Doctor') : undefined);

  const events: TimelineEvent[] = [];
  for (const t of tokens) {
    events.push({
      at: t.createdAt,
      kind: 'opd',
      title: `OPD token #${padToken(t.tokenNumber)}${t.doctorId ? ` · ${dn(t.doctorId)}` : ' · tests only'}${t.status === 'cancelled' ? ' (cancelled)' : ''}`,
      detail: t.charges.map((c) => c.label).join(', '),
    });
  }
  for (const a of admissions) {
    const label = admissionLabel(a);
    const stay = a.stays.at(-1);
    events.push({
      at: a.admittedAt,
      kind: 'admit',
      title: `${a.kind === 'er' && !a.admissionNumber ? 'ER visit' : 'Admitted'} ${label}${stay ? ` · ${stay.wardName} ${stay.bedName}` : ''}`,
      detail: [a.complaint, a.diagnosis && `Dx: ${a.diagnosis}`].filter(Boolean).join(' · '),
      href: `/admissions/${a._id}`,
    });
    if (a.status === 'discharged' && a.discharge?.at) {
      events.push({
        at: a.discharge.at,
        kind: 'discharge',
        title: `Discharged ${label}${a.discharge.type ? ` · ${a.discharge.type}` : ''}`,
        detail: [a.discharge.summary?.diagnosis, a.discharge.creditAmount ? `${formatRs(a.discharge.creditAmount)} to khata` : ''].filter(Boolean).join(' · '),
        href: `/admissions/${a._id}`,
      });
    }
  }
  for (const o of orders) {
    const abnormal = o.results.filter((r) => r.flag || r.critical);
    events.push({
      at: o.reportedAt ?? new Date(0),
      kind: 'lab',
      title: `${o.testName} report (LAB-${String(o.labNumber).padStart(4, '0')})`,
      detail: abnormal.length ? abnormal.map((r) => `${r.name} ${r.value}${r.critical ? ' CRITICAL' : r.flag ? ` ${r.flag}` : ''}`).join(', ') : o.impression || 'All within range',
      alert: o.results.some((r) => r.critical),
    });
  }
  for (const r of rxs) {
    events.push({
      at: r.createdAt,
      kind: 'rx',
      title: `Prescription · ${dn(r.doctorId)}`,
      detail: [r.diagnosis, r.medicines.map((m) => m.name).join(', ')].filter(Boolean).join(' · '),
    });
  }
  for (const s of sales) {
    events.push({
      at: s.createdAt,
      kind: 'pharmacy',
      title: `${s.type === 'return' ? 'Medicine return' : s.admissionId ? 'Ward medicines' : 'Medicines'} ${s.invoiceNumber} · ${formatRs(s.grandTotal)}`,
      detail: s.items.map((i) => i.name).join(', '),
    });
  }
  for (const a of appts) {
    events.push({ at: new Date(`${a.date}T${a.time}:00+05:00`), kind: 'appointment', title: `Appointment · ${dn(a.doctorId)} · ${a.time}`, detail: a.status });
  }
  for (const p of procs) {
    events.push({ at: p.scheduledAt ?? p.createdAt, kind: 'ot', title: `OT: ${p.name}`, detail: p.status === 'requested' ? 'advised, awaiting OT schedule' : p.status, href: p.admissionId ? `/admissions/${p.admissionId}` : undefined });
  }
  for (const k of khata) {
    events.push({ at: k.at, kind: 'khata', title: k.direction === 'in' ? `Put on khata ${formatRs(k.amount)}` : `Khata cleared ${formatRs(k.amount)}` });
  }
  events.sort((a, b) => +new Date(b.at) - +new Date(a.at));
  const counts = Object.fromEntries((['opd', 'admit', 'discharge', 'lab', 'rx', 'pharmacy', 'appointment', 'ot', 'khata'] as TimelineKind[]).map((k) => [k, events.filter((e) => e.kind === k).length])) as Record<TimelineKind, number>;
  return { events: events.slice(0, 400), counts };
}
