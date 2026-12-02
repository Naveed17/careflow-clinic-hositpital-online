import 'server-only';
import mongoose, { type ClientSession } from 'mongoose';
import { z } from 'zod';
import { zPhone } from '@/lib/pk';
import { ApiError, type ApiContext } from './api';
import { writeAudit } from './audit';
import { recordCash } from './ledger';
import { nextSequence } from './sequence';
import { rs } from '@/lib/money';
import { tokenTotals } from '@/lib/opd';
import { agingBucket, claimNo, claimOutstanding } from '@/lib/payers';
import { CarePackage, Claim, Payer, PAYER_KINDS, type ClaimDoc, type PayerDoc } from '@/models/Payer';

/** Phase 5: payer master, packages, claims and aging. */

const oid = z.string().refine((v) => mongoose.isValidObjectId(v), 'invalid id');
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));
const money = z.coerce.number().min(0).max(100_000_000);

function requireSetup(ctx: ApiContext) {
  if (!['owner', 'manager', 'super_admin'].includes(ctx.user.role)) throw new ApiError(403, 'Only the owner or manager can change panels and packages.');
}

/* ── Payers ──────────────────────────────────────────────── */

export const payerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  kind: z.enum(PAYER_KINDS),
  code: text(20),
  contactName: text(80),
  phone: zPhone,
  email: text(80),
  address: text(200),
  coPayPercent: z.coerce.number().min(0).max(100).default(0),
  creditDays: z.coerce.number().int().min(0).max(365).default(30),
  discountPercent: z.coerce.number().min(0).max(100).default(0),
  consultationFee: money.optional(),
  rateCard: z.array(z.object({ serviceId: oid, name: text(80), price: money })).max(500).default([]),
  opd: z.boolean().default(true),
  ipd: z.boolean().default(true),
  isActive: z.boolean().default(true),
});

export async function listPayers(ctx: ApiContext, all = false) {
  return Payer.find({ businessId: ctx.businessId, ...(all ? {} : { isActive: true }) }).sort({ kind: 1, name: 1 }).lean();
}

export async function savePayer(ctx: ApiContext, input: z.infer<typeof payerSchema>, id?: string) {
  requireSetup(ctx);
  const data = { ...input, rateCard: input.rateCard.map((r) => ({ ...r, price: rs(r.price) })) };
  try {
    const doc = id
      ? await Payer.findOneAndUpdate({ _id: id, businessId: ctx.businessId }, data, { new: true })
      : await Payer.create({ businessId: ctx.businessId, ...data });
    if (!doc) throw new ApiError(404, 'Payer not found.');
    await writeAudit(ctx, { action: id ? 'payer.update' : 'payer.create', entity: 'Payer', entityId: String(doc._id), entityLabel: doc.name, newValue: { coPay: doc.coPayPercent, rates: doc.rateCard.length } });
    return doc;
  } catch (err) {
    if ((err as { code?: number }).code === 11000) throw new ApiError(409, 'A payer with this name already exists.');
    throw err;
  }
}

/** Load a usable panel / insurance payer for OPD or IPD. */
export async function loadPanel(ctx: ApiContext, payerId: string | undefined, where: 'opd' | 'ipd', session?: ClientSession | null): Promise<PayerDoc> {
  if (!payerId || !mongoose.isValidObjectId(payerId)) throw new ApiError(400, 'Pick the panel / insurance company.');
  const p = await Payer.findOne({ _id: payerId, businessId: ctx.businessId, isActive: true, kind: { $ne: 'govt_card' } })
    .session(session ?? null)
    .lean();
  if (!p) throw new ApiError(404, 'Panel not found or inactive.');
  if (!p[where]) throw new ApiError(400, `${p.name} does not cover ${where === 'opd' ? 'OPD' : 'admissions'}.`);
  return p;
}

/** The govt card scheme as a payer (claims need one); made on first use. */
async function govtPayer(ctx: ApiContext, name: string, session?: ClientSession | null) {
  const found = await Payer.findOne({ businessId: ctx.businessId, kind: 'govt_card', name }).session(session ?? null).lean();
  if (found) return found;
  const [doc] = (await Payer.create([{ businessId: ctx.businessId, name, kind: 'govt_card', creditDays: 60 }] as never, { session: session ?? undefined })) as unknown as PayerDoc[];
  return doc;
}

/* ── Packages ────────────────────────────────────────────── */

export const packageSchema = z.object({
  name: z.string().trim().min(2).max(80),
  price: money,
  roomDays: z.coerce.number().int().min(0).max(60).default(0),
  covers: z
    .object({ visits: z.boolean().default(true), procedures: z.boolean().default(true), medicines: z.boolean().default(false), serviceIds: z.array(oid).max(50).default([]) })
    .default({ visits: true, procedures: true, medicines: false, serviceIds: [] }),
  notes: text(300),
  isActive: z.boolean().default(true),
});

export async function listPackages(ctx: ApiContext, all = false) {
  return CarePackage.find({ businessId: ctx.businessId, ...(all ? {} : { isActive: true }) }).sort({ name: 1 }).lean();
}

export async function savePackage(ctx: ApiContext, input: z.infer<typeof packageSchema>, id?: string) {
  requireSetup(ctx);
  const data = { ...input, price: rs(input.price) };
  try {
    const doc = id
      ? await CarePackage.findOneAndUpdate({ _id: id, businessId: ctx.businessId }, data, { new: true })
      : await CarePackage.create({ businessId: ctx.businessId, ...data });
    if (!doc) throw new ApiError(404, 'Package not found.');
    await writeAudit(ctx, { action: id ? 'package.update' : 'package.create', entity: 'CarePackage', entityId: String(doc._id), entityLabel: doc.name, newValue: { price: doc.price, roomDays: doc.roomDays } });
    return doc;
  } catch (err) {
    if ((err as { code?: number }).code === 11000) throw new ApiError(409, 'A package with this name already exists.');
    throw err;
  }
}

/** Does this admission line fall under the package? */
export function isCovered(pkg: { covers?: { visits?: boolean; procedures?: boolean; medicines?: boolean; serviceIds?: unknown[] } } | null | undefined, line: { kind: string; serviceId?: unknown }): boolean {
  if (!pkg?.covers) return false;
  const c = pkg.covers;
  if (line.kind === 'doctor_visit') return Boolean(c.visits);
  if (line.kind === 'procedure') return Boolean(c.procedures);
  if (line.kind === 'pharmacy') return Boolean(c.medicines);
  if (line.kind === 'service') return (c.serviceIds ?? []).some((s) => String(s) === String(line.serviceId));
  return false;
}

/* ── Claims ──────────────────────────────────────────────── */

interface ClaimSource {
  type: 'token' | 'admission';
  id: mongoose.Types.ObjectId;
  label: string;
  patientId?: mongoose.Types.ObjectId;
  patientName?: string;
  mrNumber?: number;
  memberNo?: string;
  serviceDate: Date;
  payer: { type: string; scheme?: string; payerId?: mongoose.Types.ObjectId };
  /** What the payer owes now. */
  amount: number;
}

/**
 * Keep the claim for a bill in step with what the payer owes. While Pending the
 * amount follows the bill (refunds, extra tests); once Submitted it is frozen and
 * a change is only noted in the claim's history. A Pending claim that drops to 0
 * (token cancelled) is removed.
 */
export async function syncClaim(ctx: ApiContext, src: ClaimSource, session?: ClientSession | null) {
  if (src.payer.type !== 'govt_card' && src.payer.type !== 'panel') return;
  const payer = src.payer.type === 'panel' && src.payer.payerId ? await Payer.findById(src.payer.payerId).session(session ?? null).lean() : await govtPayer(ctx, src.payer.scheme || 'Sehat Card', session);
  if (!payer) return;
  const amount = rs(src.amount);
  const existing = await Claim.findOne({ businessId: ctx.businessId, sourceType: src.type, sourceId: src.id }).session(session ?? null);
  if (!existing) {
    if (amount <= 0) return;
    const n = await nextSequence(ctx.businessId, 'claim', { session: session ?? undefined });
    await Claim.create(
      [
        {
          businessId: ctx.businessId,
          branchId: ctx.branchId,
          payerId: payer._id,
          payerName: payer.name,
          number: n,
          sourceType: src.type,
          sourceId: src.id,
          sourceLabel: src.label,
          patientId: src.patientId,
          patientName: src.patientName,
          mrNumber: src.mrNumber,
          memberNo: src.memberNo,
          serviceDate: src.serviceDate,
          amount,
          history: [{ at: new Date(), status: 'pending', note: `Raised for ${amount}`, byName: ctx.user.name }],
        },
      ] as never,
      { session: session ?? undefined },
    );
    return;
  }
  if (existing.amount === amount) return;
  if (existing.status === 'pending') {
    if (amount <= 0) {
      await existing.deleteOne({ session: session ?? undefined });
      return;
    }
    existing.history.push({ at: new Date(), status: 'pending', note: `Amount ${existing.amount} → ${amount}`, byName: ctx.user.name });
    existing.amount = amount;
  } else {
    existing.history.push({ at: new Date(), status: existing.status, note: `Bill changed after submission: payer now owes ${amount} (claimed ${existing.amount})`, byName: ctx.user.name });
  }
  await existing.save({ session: session ?? undefined });
}

type TokenForClaim = Parameters<typeof tokenTotals>[0] & {
  _id: mongoose.Types.ObjectId;
  tokenNumber: number;
  date: string;
  patientId: mongoose.Types.ObjectId;
  patientSnapshot: { name: string; mrNumber: number };
  payer: { type: string; scheme?: string; payerId?: mongoose.Types.ObjectId; memberNo?: string; cnic?: string };
  createdAt?: Date;
};

export function syncTokenClaim(ctx: ApiContext, t: TokenForClaim, session?: ClientSession | null) {
  return syncClaim(
    ctx,
    {
      type: 'token',
      id: t._id,
      label: `Token #${String(t.tokenNumber).padStart(3, '0')} · ${t.date}`,
      patientId: t.patientId,
      patientName: t.patientSnapshot.name,
      mrNumber: t.patientSnapshot.mrNumber,
      memberNo: t.payer.memberNo ?? t.payer.cnic,
      serviceDate: t.createdAt ?? new Date(),
      payer: t.payer,
      amount: t.status === 'cancelled' ? 0 : tokenTotals(t).schemeDue,
    },
    session,
  );
}

export const claimListSchema = z.object({ status: z.string().optional(), payerId: z.string().optional() });

export async function listClaims(ctx: ApiContext, q: { status?: string | null; payerId?: string | null; search?: string | null }) {
  const filter: Record<string, unknown> = { businessId: ctx.businessId, branchId: ctx.branchId };
  if (q.status === 'open') filter.status = { $in: ['pending', 'submitted', 'approved', 'partly_approved'] };
  else if (q.status) filter.status = q.status;
  if (q.payerId && mongoose.isValidObjectId(q.payerId)) filter.payerId = q.payerId;
  const s = (q.search ?? '').trim();
  if (s) {
    const rx = { $regex: s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    filter.$or = [{ patientName: rx }, { sourceLabel: rx }, { memberNo: rx }, ...(/^\d+$/.test(s) ? [{ number: Number(s) }, { mrNumber: Number(s) }] : [])];
  }
  const rows = await Claim.find(filter).sort({ serviceDate: -1 }).limit(500).lean();
  return rows.map((c) => ({ ...c, claimNo: claimNo(c.number), outstanding: claimOutstanding(c) }));
}

export const claimActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('submit'), payerRef: text(60) }),
  z.object({ action: z.literal('approve'), approvedAmount: money, reason: text(300) }),
  z.object({ action: z.literal('reject'), reason: z.string().trim().min(3).max(300) }),
  z.object({ action: z.literal('pay'), amount: money.refine((v) => v >= 1, 'at least 1'), method: z.enum(['bank', 'cheque', 'cash', 'easypaisa', 'jazzcash']), reference: text(60) }),
]);

function requireClaims(ctx: ApiContext) {
  if (!['owner', 'manager', 'accountant', 'super_admin'].includes(ctx.user.role)) throw new ApiError(403, 'Only the owner, manager or accountant can work claims.');
}

/**
 * Lifecycle: Pending → Submitted → Approved (full) / Partly approved (deduction
 * with a reason) / Rejected → Paid. Payments may come in parts; the claim is
 * Paid when nothing is outstanding. Money received goes into the cash ledger.
 */
export async function actOnClaim(ctx: ApiContext, id: string, input: z.infer<typeof claimActionSchema>) {
  requireClaims(ctx);
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid claim.');
  const c = await Claim.findOne({ _id: id, businessId: ctx.businessId });
  if (!c) throw new ApiError(404, 'Claim not found.');
  const log = (note: string) => c.history.push({ at: new Date(), status: c.status, note, byName: ctx.user.name });
  if (input.action === 'submit') {
    if (c.status !== 'pending') throw new ApiError(400, `Claim is already ${c.status}.`);
    c.status = 'submitted';
    c.submittedAt = new Date();
    c.payerRef = input.payerRef;
    log(`Submitted${input.payerRef ? ` (ref ${input.payerRef})` : ''}`);
  } else if (input.action === 'approve') {
    if (!['submitted', 'pending'].includes(c.status)) throw new ApiError(400, `Claim is ${c.status}.`);
    const approved = rs(input.approvedAmount);
    if (approved > c.amount) throw new ApiError(400, `Approved amount is more than claimed (${c.amount}).`);
    if (approved < c.amount && !input.reason) throw new ApiError(400, 'Write the reason for the deduction.');
    if (approved === 0) throw new ApiError(400, 'Use Reject when nothing is approved.');
    c.approvedAmount = approved;
    c.deduction = c.amount - approved;
    c.deductionReason = input.reason;
    c.status = approved === c.amount ? 'approved' : 'partly_approved';
    if (!c.submittedAt) c.submittedAt = new Date();
    log(approved === c.amount ? `Approved ${approved}` : `Approved ${approved}, deducted ${c.deduction}: ${input.reason}`);
  } else if (input.action === 'reject') {
    if (['paid', 'rejected'].includes(c.status)) throw new ApiError(400, `Claim is ${c.status}.`);
    c.status = 'rejected';
    c.deduction = c.amount;
    c.deductionReason = input.reason;
    log(`Rejected: ${input.reason}`);
  } else {
    if (!['approved', 'partly_approved', 'submitted'].includes(c.status)) throw new ApiError(400, `A ${c.status} claim cannot be paid.`);
    const left = claimOutstanding(c);
    const amount = rs(input.amount);
    if (amount > left) throw new ApiError(400, `Only ${left} is outstanding on ${claimNo(c.number)}.`);
    if (c.status === 'submitted') {
      // Paid without a separate approval: the payment is the approval.
      c.approvedAmount = c.amount;
      c.deduction = 0;
    }
    c.paidAmount = rs((c.paidAmount ?? 0) + amount);
    c.paidAt = new Date();
    c.paymentRef = input.reference ?? c.paymentRef;
    if (claimOutstanding({ ...c.toObject(), status: 'approved' }) === 0) c.status = 'paid';
    else if (c.status === 'submitted') c.status = 'approved';
    log(`Received ${amount} by ${input.method}${input.reference ? ` (${input.reference})` : ''}`);
    await recordCash(ctx, { direction: 'in', amount, method: input.method, category: 'other', kind: 'claim_payment', source: { model: 'Claim', id: c._id, label: claimNo(c.number) }, patientId: c.patientId, note: `${c.payerName} claim` });
  }
  await c.save();
  await writeAudit(ctx, { action: `claim.${input.action}`, entity: 'Claim', entityId: String(c._id), entityLabel: `${claimNo(c.number)} · ${c.payerName} · ${c.patientName}`, newValue: { status: c.status, approved: c.approvedAmount, paid: c.paidAmount } });
  return { ...c.toObject(), claimNo: claimNo(c.number), outstanding: claimOutstanding(c) };
}

/** Bulk submit (a batch sent to one payer). */
export async function submitClaims(ctx: ApiContext, ids: string[], payerRef?: string) {
  requireClaims(ctx);
  let done = 0;
  for (const id of ids) {
    const c = await Claim.findOne({ _id: id, businessId: ctx.businessId, status: 'pending' }).select('_id').lean();
    if (!c) continue;
    await actOnClaim(ctx, id, { action: 'submit', payerRef });
    done += 1;
  }
  return { submitted: done };
}

/** Aging: what each payer still owes, by days since the service (0-30, 31-60, 61-90, 90+). */
export async function claimsAging(ctx: ApiContext) {
  const [claims, payers] = await Promise.all([
    Claim.find({ businessId: ctx.businessId, branchId: ctx.branchId, status: { $in: ['pending', 'submitted', 'approved', 'partly_approved'] } }).lean(),
    Payer.find({ businessId: ctx.businessId }).select('name kind creditDays').lean(),
  ]);
  const now = Date.now();
  const rows = new Map<string, { payerId: string; payer: string; kind: string; creditDays: number; count: number; pending: number; buckets: Record<string, number>; overdue: number; total: number }>();
  for (const c of claims as ClaimDoc[]) {
    const out = claimOutstanding(c);
    if (out <= 0) continue;
    const p = payers.find((x) => String(x._id) === String(c.payerId));
    const key = String(c.payerId);
    const row = rows.get(key) ?? { payerId: key, payer: c.payerName ?? p?.name ?? '—', kind: p?.kind ?? '', creditDays: p?.creditDays ?? 30, count: 0, pending: 0, buckets: { '0-30': 0, '31-60': 0, '61-90': 0, '90+': 0 }, overdue: 0, total: 0 };
    const days = Math.floor((now - +new Date(c.serviceDate)) / 86400000);
    row.count += 1;
    if (c.status === 'pending') row.pending += out;
    row.buckets[agingBucket(days)] += out;
    if (days > row.creditDays) row.overdue += out;
    row.total += out;
    rows.set(key, row);
  }
  const list = [...rows.values()].sort((a, b) => b.total - a.total);
  return { rows: list, total: list.reduce((s, r) => s + r.total, 0) };
}
