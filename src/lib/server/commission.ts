import 'server-only';
import mongoose, { type ClientSession } from 'mongoose';
import { z } from 'zod';
import { ApiError, type ApiContext } from './api';
import { writeAudit } from './audit';
import { recordCash } from './ledger';
import { nextSequence, SEQ } from './sequence';
import { withTransaction } from './tx';
import { categoryOf, lineShare, payoutNo, type CommissionCategory, type CommissionRule, type DiscountMode } from '@/lib/commission';
import { Service } from '@/models/Service';
import { ensureXrayProfile } from './xrayProfile';
import { rs } from '@/lib/money';
import { pkDate } from '@/lib/tz';
import { Doctor } from '@/models/Doctor';
import { DoctorEarning, DoctorPayout, type DoctorEarningDoc, type DoctorPayoutDoc } from '@/models/DoctorEarning';

interface LineIn {
  _id: mongoose.Types.ObjectId;
  kind: string;
  label: string;
  doctorId?: mongoose.Types.ObjectId;
  price: number;
  discount?: number;
  refunds: { amount: number }[];
  payerShare?: string;
  serviceId?: mongoose.Types.ObjectId;
}

interface SourceIn {
  type: 'token' | 'admission';
  id: mongoose.Types.ObjectId;
  label: string;
  patientName?: string;
  /** Consultation lines fall back to the token's doctor. */
  doctorId?: mongoose.Types.ObjectId;
  /** Doctor who referred / ordered the tests: earns the "referral" share on lab and X-Ray lines. */
  referrerId?: mongoose.Types.ObjectId;
  lines: LineIn[];
  /** Credit / govt-card money not received yet → shares wait as Pending (setting). */
  unrealised: boolean;
}

/**
 * Brings a token's or admission's commission rows in line with its charge lines
 * (handover 6.11, parity rule 9). Idempotent: computes each line's share and
 * appends only the difference. A refund or cancel therefore adds a negative
 * row at the rate used first, and paid rows are never touched.
 */
export async function syncEarnings(ctx: ApiContext, src: SourceIn, session?: ClientSession | null): Promise<void> {
  const settings = ctx.business.settings ?? {};
  const mode = (settings.commissionDiscountMode ?? 'hospital_first') as DiscountMode;
  const status = settings.commissionPayableOn === 'realisation' && src.unrealised ? 'pending' : 'payable';

  const lines: { l: LineIn; category: CommissionCategory | null; doctorId?: mongoose.Types.ObjectId }[] = src.lines
    .map((l) => ({ l, category: categoryOf(l.kind), doctorId: l.doctorId ?? (l.kind === 'consultation' ? src.doctorId : undefined) }))
    .filter((x) => x.category && x.doctorId);
  // Referral share: the referring doctor earns on every lab / X-Ray test line, besides whoever performs it.
  if (src.referrerId) {
    const svcIds = src.lines.filter((l) => l.kind === 'service' && l.serviceId).map((l) => l.serviceId!);
    const diag = svcIds.length
      ? new Set(
          (await Service.find({ _id: { $in: svcIds }, category: { $in: ['lab', 'radiology'] } }).select('_id').session(session ?? null).lean()).map((s) => String(s._id)),
        )
      : new Set<string>();
    for (const l of src.lines) {
      if (l.kind === 'service' && l.serviceId && diag.has(String(l.serviceId))) lines.push({ l, category: 'referral', doctorId: src.referrerId });
    }
  }
  // Doctor tests (ECG, Echo, ETT, USG…): nobody fixed on the line, and the ordering doctor
  // performs this test himself → he earns his own rate for it.
  const perfRule = new Map<string, CommissionRule>();
  if (src.referrerId) {
    const ref = await Doctor.findOne({ _id: src.referrerId, businessId: ctx.businessId }).select('testShares').session(session ?? null).lean();
    const mine = new Map((ref?.testShares ?? []).filter((t) => t.value > 0).map((t) => [String(t.serviceId), { type: t.type, value: t.value } as CommissionRule]));
    for (const l of src.lines) {
      const rule = l.kind === 'service' && !l.doctorId && l.serviceId ? mine.get(String(l.serviceId)) : undefined;
      if (!rule) continue;
      lines.push({ l, category: 'diagnostics', doctorId: src.referrerId });
      perfRule.set(`${String(l._id)}:${String(src.referrerId)}`, rule);
    }
  }
  const existing = await DoctorEarning.find({ businessId: ctx.businessId, sourceType: src.type, sourceId: src.id })
    .sort({ createdAt: 1 })
    .session(session ?? null)
    .lean();
  if (lines.length === 0 && existing.length === 0) return;

  const doctors = await Doctor.find({ _id: { $in: lines.map((x) => x.doctorId!) }, businessId: ctx.businessId })
    .select('name isOwner commission')
    .session(session ?? null)
    .lean();
  const docById = new Map(doctors.map((d) => [String(d._id), d]));
  // Per-test share for the performer (e.g. ECG 30%, Echo 50%) beats their Diagnostics rate.
  const perfSvcIds = lines.filter((x) => x.category === 'diagnostics' && x.l.serviceId).map((x) => x.l.serviceId!);
  const testShare = new Map(
    perfSvcIds.length
      ? (await Service.find({ _id: { $in: perfSvcIds }, 'share.value': { $gt: 0 } }).select('share').session(session ?? null).lean()).map((sv) => [String(sv._id), sv.share as CommissionRule])
      : [],
  );
  // One running total per charge line AND kind of share (a test line can carry a performer and a referral share).
  const key = (lineId: unknown, category: string) => `${String(lineId)}:${category === 'referral' ? 'referral' : 'main'}`;
  const byLine = new Map<string, DoctorEarningDoc[]>();
  for (const e of existing) byLine.set(key(e.lineId, e.category), [...(byLine.get(key(e.lineId, e.category)) ?? []), e]);

  const rows: Partial<DoctorEarningDoc>[] = [];
  for (const { l, category, doctorId } of lines) {
    const prior = byLine.get(key(l._id, category!)) ?? [];
    const doctor = docById.get(String(doctorId));
    if (!doctor) continue;
    // Original rate wins once a row exists; owner doctors earn nothing.
    const rule: CommissionRule | undefined = prior[0]?.ruleType
      ? { type: prior[0].ruleType, value: prior[0].ruleValue ?? 0 }
      : doctor.isOwner
        ? undefined
        : category === 'diagnostics'
          ? (perfRule.get(`${String(l._id)}:${String(doctorId)}`) ?? (l.serviceId ? testShare.get(String(l.serviceId)) : undefined) ?? doctor.commission?.diagnostics)
          : doctor.commission?.[category!];
    const refunded = l.refunds.reduce((s, r) => s + rs(r.amount), 0);
    const target = lineShare(rule, { price: l.price, discount: l.discount, refunded }, mode);
    const delta = rs(target - prior.reduce((s, e) => s + e.amount, 0));
    if (delta === 0) continue;
    rows.push({
      businessId: ctx.businessId as never,
      branchId: ctx.branchId as never,
      doctorId: doctorId!,
      doctorName: doctor.name,
      category: category!,
      sourceType: src.type,
      sourceId: src.id,
      lineId: l._id,
      sourceLabel: src.label,
      patientName: src.patientName,
      lineLabel: l.label,
      linePrice: l.price,
      ruleType: rule?.type,
      ruleValue: rule?.value,
      amount: delta,
      status,
      date: pkDate(),
      note: prior.length ? (delta < 0 ? 'Reversal (refund/cancel)' : 'Adjustment') : undefined,
    });
  }
  if (rows.length) await DoctorEarning.insertMany(rows, { session: session ?? undefined });
}

/* ══ Token / admission adapters ═══════════════════════════ */

type TokenLike = {
  _id: mongoose.Types.ObjectId;
  tokenNumber: number;
  date: string;
  doctorId?: mongoose.Types.ObjectId;
  orderedByDoctorId?: mongoose.Types.ObjectId;
  patientSnapshot: { name: string };
  payer: { type: string };
  payments: { method: string; amount: number }[];
  charges: LineIn[];
};

export function syncTokenEarnings(ctx: ApiContext, t: TokenLike, session?: ClientSession | null) {
  const onCredit = t.payments.filter((p) => p.method === 'credit').reduce((s, p) => s + p.amount, 0);
  return syncEarnings(
    ctx,
    {
      type: 'token',
      id: t._id,
      label: `Token ${t.tokenNumber} · ${t.date}`,
      patientName: t.patientSnapshot?.name,
      doctorId: t.doctorId,
      // Test tokens: the doctor named as "Ordered by"; consultation tokens: the consulting doctor who added the tests.
      referrerId: t.orderedByDoctorId ?? t.doctorId,
      lines: t.charges,
      unrealised: t.payer?.type === 'govt_card' || onCredit > 0,
    },
    session,
  );
}

type AdmissionLike = {
  _id: mongoose.Types.ObjectId;
  status: string;
  label: string;
  doctorId?: mongoose.Types.ObjectId;
  patientSnapshot: { name: string };
  payer?: { type: string };
  discharge?: { creditAmount?: number };
  charges: LineIn[];
};

/** IPD visits, diagnostics and OT are counted at discharge (handover 6.11). */
export function syncAdmissionEarnings(ctx: ApiContext, a: AdmissionLike, session?: ClientSession | null) {
  if (a.status !== 'discharged') return Promise.resolve();
  return syncEarnings(
    ctx,
    {
      type: 'admission',
      id: a._id,
      label: a.label,
      patientName: a.patientSnapshot?.name,
      referrerId: a.doctorId,
      lines: a.charges,
      unrealised: a.payer?.type === 'govt_card' || (a.discharge?.creditAmount ?? 0) > 0,
    },
    session,
  );
}

/* ══ Payouts ══════════════════════════════════════════════ */

const PAYOUT_ROLES = ['owner', 'manager', 'accountant', 'super_admin'];
function requirePayoutRole(ctx: ApiContext) {
  if (!PAYOUT_ROLES.includes(ctx.user.role)) throw new ApiError(403, 'Only the owner, manager or accountant can do this.');
}

/** Per doctor: Payable / Pending / Paid. */
export async function payoutSummary(ctx: ApiContext) {
  const [sums, doctors] = await Promise.all([
    DoctorEarning.aggregate<{ _id: { d: mongoose.Types.ObjectId; s: string }; total: number }>([
      { $match: { businessId: new mongoose.Types.ObjectId(String(ctx.businessId)) } },
      { $group: { _id: { d: '$doctorId', s: '$status' }, total: { $sum: '$amount' } } },
    ]),
    Doctor.find({ businessId: ctx.businessId }).select('name specialization isOwner isActive commission').sort({ name: 1 }).lean(),
  ]);
  return doctors
    .map((d) => {
      const pick = (s: string) => rs(sums.find((x) => String(x._id.d) === String(d._id) && x._id.s === s)?.total ?? 0);
      return { _id: String(d._id), name: d.name, specialization: d.specialization, isOwner: d.isOwner, isActive: d.isActive, commission: d.commission ?? {}, payable: pick('payable'), pending: pick('pending'), paid: pick('paid') };
    })
    .filter((d) => d.isActive || d.payable || d.pending || d.paid);
}

export async function earningLines(ctx: ApiContext, doctorId: string, q: { status?: string | null; from?: string | null; to?: string | null }) {
  if (!mongoose.isValidObjectId(doctorId)) throw new ApiError(400, 'Invalid doctor.');
  const filter: Record<string, unknown> = { businessId: ctx.businessId, doctorId };
  if (q.status) filter.status = q.status;
  if (q.from || q.to) filter.date = { ...(q.from ? { $gte: q.from } : {}), ...(q.to ? { $lte: q.to } : {}) };
  const [lines, payouts] = await Promise.all([
    DoctorEarning.find(filter).sort({ createdAt: -1 }).limit(1000).lean(),
    DoctorPayout.find({ businessId: ctx.businessId, doctorId }).sort({ createdAt: -1 }).limit(100).lean(),
  ]);
  return { lines, payouts };
}

export const releaseSchema = z.object({ ids: z.array(z.string()).max(1000).optional() });

/** Pending → Payable (money for credit / govt-card bills received). */
export async function releasePending(ctx: ApiContext, doctorId: string, input: z.infer<typeof releaseSchema>) {
  requirePayoutRole(ctx);
  const filter: Record<string, unknown> = { businessId: ctx.businessId, doctorId, status: 'pending' };
  if (input.ids?.length) filter._id = { $in: input.ids.filter((i) => mongoose.isValidObjectId(i)) };
  const r = await DoctorEarning.updateMany(filter, { $set: { status: 'payable' } });
  await writeAudit(ctx, { action: 'doctor_earning.release', entity: 'Doctor', entityId: doctorId, newValue: { released: r.modifiedCount } });
  return { released: r.modifiedCount };
}

export const paySchema = z.object({
  method: z.enum(['cash', 'bank', 'easypaisa', 'jazzcash', 'cheque']),
  reference: z.string().trim().max(60).optional(),
  note: z.string().trim().max(200).optional(),
});

/** Pays everything Payable for the doctor as one voucher DP-0001. */
export async function payDoctor(ctx: ApiContext, doctorId: string, input: z.infer<typeof paySchema>) {
  requirePayoutRole(ctx);
  if (!mongoose.isValidObjectId(doctorId)) throw new ApiError(400, 'Invalid doctor.');
  const payout = await withTransaction(async (session) => {
    const doctor = await Doctor.findOne({ _id: doctorId, businessId: ctx.businessId }).session(session ?? null).lean();
    if (!doctor) throw new ApiError(404, 'Doctor not found.');
    const rows = await DoctorEarning.find({ businessId: ctx.businessId, doctorId, status: 'payable' }).session(session ?? null).lean();
    const total = rs(rows.reduce((s, r) => s + r.amount, 0));
    if (total < 1) throw new ApiError(400, 'Nothing payable for this doctor.');
    const n = await nextSequence(ctx.businessId, SEQ.payout, { session: session ?? undefined });
    const [p] = (await DoctorPayout.create(
      [
        {
          businessId: ctx.businessId,
          branchId: ctx.branchId,
          number: n,
          voucher: payoutNo(n),
          doctorId: doctor._id,
          doctorName: doctor.name,
          amount: total,
          method: input.method,
          reference: input.reference || undefined,
          note: input.note || undefined,
          lineCount: rows.length,
          byId: ctx.user.id,
          byName: ctx.user.name,
        },
      ] as never,
      { session: session ?? undefined },
    )) as unknown as DoctorPayoutDoc[];
    await DoctorEarning.updateMany({ _id: { $in: rows.map((r) => r._id) } }, { $set: { status: 'paid', payoutId: p._id } }, { session: session ?? undefined });
    await recordCash(
      ctx,
      { direction: 'out', amount: total, method: input.method, category: 'payout', kind: 'doctor_payout', source: { model: 'DoctorPayout', id: p._id, label: p.voucher }, doctorId: doctor._id, note: input.note },
      session ?? undefined,
    );
    return p;
  });
  await writeAudit(ctx, { action: 'doctor.payout', entity: 'DoctorPayout', entityId: String(payout._id), entityLabel: `${payout.voucher} · ${payout.doctorName}`, newValue: { amount: payout.amount, method: payout.method } });
  return payout;
}

/** The logged-in doctor's own lines (My Earnings). */
export async function myEarnings(ctx: ApiContext, q: { from?: string | null; to?: string | null }) {
  // X-Ray technician: find / link / create their X-Ray share profile automatically.
  await ensureXrayProfile(ctx);
  const doctor = await Doctor.findOne({ businessId: ctx.businessId, userId: ctx.user.id }).select('name commission').lean();
  if (!doctor) {
    throw new ApiError(
      404,
      ctx.user.role === 'lab_tech'
        ? 'Your login is not linked to a Lab staff profile yet. Ask the owner to add you under Lab → Lab staff & share and link your login.'
        : 'Your login is not linked to a doctor profile. Ask the owner to link it on the Users page.',
    );
  }
  const { lines, payouts } = await earningLines(ctx, String(doctor._id), q);
  const totals = { payable: 0, pending: 0, paid: 0 };
  const all = await DoctorEarning.aggregate<{ _id: string; total: number }>([
    { $match: { businessId: new mongoose.Types.ObjectId(String(ctx.businessId)), doctorId: doctor._id } },
    { $group: { _id: '$status', total: { $sum: '$amount' } } },
  ]);
  for (const s of all) totals[s._id as keyof typeof totals] = rs(s.total);
  return { doctor: { _id: String(doctor._id), name: doctor.name, testShare: doctor.commission?.diagnostics ?? null }, totals, lines, payouts };
}
