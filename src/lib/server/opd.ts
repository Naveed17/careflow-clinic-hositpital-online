import 'server-only';
import mongoose, { type ClientSession } from 'mongoose';
import { z } from 'zod';
import { zCnic } from '@/lib/pk';
import { ApiError, type ApiContext } from './api';
import { nextSequence, SEQ } from './sequence';
import { recordCash } from './ledger';
import { writeAudit } from './audit';
import { withTransaction } from './tx';
import { syncTokenEarnings } from './commission';
import { checkRefundLimit } from './limits';
import { loadPanel, syncTokenClaim } from './payers';
import { coPayOf, panelPrice } from '@/lib/payers';
import { Token, type ChargeLineDoc, type TokenDoc } from '@/models/Token';
import { Patient } from '@/models/Patient';
import { Doctor } from '@/models/Doctor';
import { Department } from '@/models/Department';
import { Service } from '@/models/Service';
import { Appointment } from '@/models/Appointment';
import { cancelOrders, createOrdersForToken } from './lab';
import { pkDate } from '@/lib/tz';
import { rs, PAYMENT_METHODS, type PaymentMethod } from '@/lib/money';
import {
  ACTIVE_STATUSES,
  FEE_TYPES,
  PAYER_TYPES,
  STATUS_FLOW,
  TOKEN_STATUSES,
  TOKEN_TYPES,
  ageLabel,
  consultationPrice,
  lineNet,
  lineRefundable,
  padToken,
  patientDisplayName,
  tokenTotals,
  isTestToken,
  type TokenStatus,
} from '@/lib/opd';

const oid = z.string().refine((v) => mongoose.isValidObjectId(v), 'invalid id');
const money = z.coerce.number().min(0).max(10_000_000);
const receiveMethod = z.enum(PAYMENT_METHODS);

export const createTokenSchema = z.object({
  patientId: oid,
  departmentId: oid.optional(),
  doctorId: oid.optional(),
  /** Test Only: the doctor who ordered the tests. */
  orderedByDoctorId: oid.optional(),
  type: z.enum(TOKEN_TYPES).default('regular'),
  feeType: z.enum(FEE_TYPES).default('full'),
  customFee: money.optional(),
  /** Rs off the consultation. */
  discount: money.default(0),
  services: z.array(z.object({ serviceId: oid, discount: money.default(0) })).max(50).default([]),
  payer: z
    .object({
      type: z.enum(PAYER_TYPES).default('cash'),
      region: z.string().max(40).optional(),
      cnic: zCnic,
      /** Phase 5: panel / insurance. */
      payerId: z.string().optional(),
      memberNo: z.string().trim().max(40).optional(),
    })
    .default({ type: 'cash', cnic: undefined }),
  referredBy: z.string().trim().max(120).optional(),
  reason: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(500).optional(),
  vitals: z
    .object({
      bp: z.string().max(20).optional(),
      pulse: z.coerce.number().min(0).max(300).optional(),
      temp: z.coerce.number().min(80).max(115).optional(),
      weight: z.coerce.number().min(0).max(400).optional(),
      height: z.coerce.number().min(0).max(250).optional(),
      spo2: z.coerce.number().min(0).max(100).optional(),
      sugar: z.coerce.number().min(0).max(1000).optional(),
    })
    .optional(),
  payment: z
    .object({
      method: receiveMethod.default('cash'),
      /** Amount received now. Missing = the full amount. Anything short goes to the khata. */
      amount: money.optional(),
    })
    .default({ method: 'cash' }),
});
export type CreateTokenInput = z.infer<typeof createTokenSchema>;

/** Discount checks are on the server (handover 3.2, LocalPro gap 11.1). */
function checkDiscount(ctx: ApiContext, price: number, discount: number, what: string): void {
  if (discount <= 0) return;
  if (discount > price) throw new ApiError(400, `${what}: discount is more than the price.`);
  ctx.require('canApplyDiscount');
  const max = ctx.session.sessionUser.permissions.maxDiscountPercent;
  if (price > 0 && (discount / price) * 100 > max + 0.001) {
    throw new ApiError(403, `${what}: you can give at most ${max}% discount.`);
  }
}

function tokenScope(ctx: ApiContext, doctorId?: mongoose.Types.ObjectId, departmentId?: mongoose.Types.ObjectId, xray = false) {
  // X-Ray tokens always run on their own daily series (X-Ray room calls 1, 2, 3…).
  if (xray) return { scope: 'doctor' as const, id: 'xray' };
  const mode = (ctx.business.settings?.tokenNumbering ?? 'doctor') as 'hospital' | 'department' | 'doctor';
  if (mode === 'doctor' && doctorId) return { scope: 'doctor' as const, id: String(doctorId) };
  if (mode === 'department' && departmentId) return { scope: 'department' as const, id: String(departmentId) };
  if (mode === 'doctor' && !doctorId) return { scope: 'doctor' as const, id: 'tests' }; // Test Only tokens
  return { scope: 'hospital' as const, id: String(ctx.branchId) };
}

/** Records a patient payment: ledger row + payment on token + khata if credit. */
async function takePayment(
  ctx: ApiContext,
  token: TokenDoc & mongoose.Document,
  amount: number,
  method: PaymentMethod,
  session: ClientSession | undefined,
): Promise<void> {
  amount = rs(amount);
  if (amount <= 0) return;
  token.payments.push({
    amount,
    method,
    at: new Date(),
    by: ctx.user.id,
    byName: ctx.user.name,
  } as never);
  if (method === 'credit') {
    await Patient.updateOne(
      { _id: token.patientId, businessId: ctx.businessId },
      { $inc: { 'credit.currentBalance': amount } },
      { session },
    );
  }
  await recordCash(
    ctx,
    {
      direction: 'in',
      amount,
      method,
      category: method === 'credit' ? 'credit' : 'opd',
      kind: method === 'credit' ? 'opd_credit' : 'opd_payment',
      source: { model: 'Token', id: token._id, label: `Token #${padToken(token.tokenNumber)} (${token.date})` },
      patientId: token.patientId,
      doctorId: token.doctorId,
      departmentId: token.departmentId,
    },
    session,
  );
}

export async function createToken(ctx: ApiContext, input: CreateTokenInput) {
  const settings = ctx.business.settings ?? {};
  const testOnly = isTestToken(input.type);
  const xray = input.type === 'xray';
  if (!testOnly && !input.doctorId) throw new ApiError(400, 'Select a doctor.');
  if (testOnly && input.services.length === 0) throw new ApiError(400, xray ? 'An X-Ray token needs at least one X-Ray test.' : 'A Test Only token needs at least one test or service.');
  if (xray && input.doctorId) throw new ApiError(400, 'An X-Ray token has no consulting doctor.');

  const patient = await Patient.findOne({ _id: input.patientId, businessId: ctx.businessId, isDeleted: false });
  if (!patient) throw new ApiError(404, 'Patient not found.');

  const doctor = input.doctorId
    ? await Doctor.findOne({ _id: input.doctorId, businessId: ctx.businessId, isActive: true }).lean()
    : null;
  if (input.doctorId && !doctor) throw new ApiError(404, 'Doctor not found or inactive.');
  if (doctor?.shareOnly) throw new ApiError(400, `${doctor.name} is a share partner, not an OPD doctor.`);
  const orderedBy =
    testOnly && input.orderedByDoctorId ? await Doctor.findOne({ _id: input.orderedByDoctorId, businessId: ctx.businessId }).select('_id').lean() : null;
  if (testOnly && input.orderedByDoctorId && !orderedBy) throw new ApiError(404, 'Ordering doctor not found.');
  if (doctor && doctor.branchIds.length > 0 && !doctor.branchIds.some((b) => b.equals(ctx.branchId))) {
    throw new ApiError(400, 'This doctor does not sit in this branch.');
  }

  const departmentId = input.departmentId
    ? new mongoose.Types.ObjectId(input.departmentId)
    : doctor?.departmentId;
  const department = departmentId
    ? await Department.findOne({ _id: departmentId, businessId: ctx.businessId }).lean()
    : null;
  if (departmentId && !department) throw new ApiError(404, 'Department not found.');

  // Govt card (Sehat Card) checks.
  const isGovt = input.payer.type === 'govt_card';
  if (isGovt) {
    if (!settings.govtCardOpd) throw new ApiError(400, 'Govt card is not turned on for OPD in Settings.');
    if (!department?.govtCard?.enabled) throw new ApiError(400, 'This department does not accept the govt card.');
    const cnic = (input.payer.cnic || patient.cnic || '').replace(/\D/g, '');
    if (cnic.length !== 13) throw new ApiError(400, 'Govt card needs the patient’s 13-digit CNIC.');
    const regions = department.govtCard.regions ?? [];
    if (regions.length > 0 && (!input.payer.region || !regions.includes(input.payer.region as never))) {
      throw new ApiError(400, 'This patient’s region is not covered for this department.');
    }
  }

  // Phase 5: corporate panel / insurance (rate card + co-pay).
  const isPanel = input.payer.type === 'panel';
  const panel = isPanel ? await loadPanel(ctx, input.payer.payerId, 'opd') : null;

  const today = pkDate();
  // CareFlow bug: a returning patient reset their old token to Waiting. Here we block a second
  // open token with the same doctor and point to the existing one.
  if (doctor) {
    const open = await Token.findOne({
      businessId: ctx.businessId,
      branchId: ctx.branchId,
      date: today,
      patientId: patient._id,
      doctorId: doctor._id,
      status: { $in: ACTIVE_STATUSES },
    }).lean();
    if (open) {
      throw new ApiError(409, `This patient already has token #${padToken(open.tokenNumber)} with this doctor today.`);
    }
  }

  // Build charge lines (F3).
  const payerShare = isGovt || isPanel ? ('scheme' as const) : ('patient' as const);
  const charges: Partial<ChargeLineDoc>[] = [];
  if (doctor) {
    const price = panel?.consultationFee != null ? rs(panel.consultationFee) : consultationPrice(input.feeType, doctor.consultationFee, input.customFee);
    const discount = rs(input.discount);
    checkDiscount(ctx, price, discount, 'Consultation');
    charges.push({
      kind: 'consultation',
      label: `Consultation: ${doctor.name}`,
      doctorId: doctor._id,
      feeType: input.feeType,
      price,
      discount: isGovt || isPanel ? 0 : discount,
      payerShare,
      coPay: panel ? coPayOf(price, panel.coPayPercent) : undefined,
      refunds: [],
      addedBy: ctx.user.id,
      addedAt: new Date(),
    });
  }
  if (input.services.length > 0) {
    const ids = input.services.map((s) => s.serviceId);
    const services = await Service.find({ _id: { $in: ids }, businessId: ctx.businessId, isActive: true }).lean();
    const byId = new Map(services.map((s) => [String(s._id), s]));
    for (const item of input.services) {
      const svc = byId.get(item.serviceId);
      if (!svc) throw new ApiError(404, 'A selected test/service was not found.');
      if (xray && svc.category !== 'radiology') throw new ApiError(400, `${svc.name} is not an X-Ray test. Use a Test Only token for it.`);
      const discount = isGovt || isPanel ? 0 : rs(item.discount);
      checkDiscount(ctx, svc.price, discount, svc.name);
      const price = panel ? panelPrice(svc.price, String(svc._id), panel) : rs(svc.price);
      charges.push({
        kind: 'service',
        serviceId: svc._id,
        label: svc.name,
        doctorId: svc.earningDoctorId,
        price,
        discount,
        payerShare,
        coPay: panel ? coPayOf(price, panel.coPayPercent) : undefined,
        status: svc.category === 'lab' || svc.category === 'radiology' ? 'pending' : undefined,
        refunds: [],
        addedBy: ctx.user.id,
        addedAt: new Date(),
      });
    }
  }

  const scope = tokenScope(ctx, doctor?._id, departmentId ?? undefined, xray);

  const token = await withTransaction(async (session) => {
    const tokenNumber = await nextSequence(ctx.businessId, SEQ.token(today, scope.scope, scope.id), { session });
    const treatmentNumber = await nextSequence(ctx.businessId, SEQ.treatment, {
      start: settings.treatmentNumberStart ?? 1,
      session,
    });
    const [doc] = await Token.create(
      [
        {
          businessId: ctx.businessId,
          branchId: ctx.branchId,
          date: today,
          tokenNumber,
          treatmentNumber,
          type: input.type,
          status: 'waiting',
          patientId: patient._id,
          patientSnapshot: {
            name: patient.name,
            mrNumber: patient.mrNumber,
            guardian: patient.guardianRelation && patient.guardianName ? `${patient.guardianRelation} ${patient.guardianName}` : undefined,
            age: ageLabel(patient),
            gender: patient.gender,
            phone: patient.phone,
          },
          doctorId: doctor?._id,
          orderedByDoctorId: orderedBy?._id,
          departmentId,
          payer: isGovt
            ? {
                type: 'govt_card',
                scheme: settings.govtCardSchemeName || 'Sehat Card',
                region: input.payer.region,
                cnic: input.payer.cnic || patient.cnic,
              }
            : panel
              ? { type: 'panel', scheme: panel.name, payerId: panel._id, coPayPercent: panel.coPayPercent, memberNo: input.payer.memberNo }
              : { type: 'cash' },
          referredBy: input.referredBy,
          reason: input.reason,
          notes: input.notes,
          vitals: input.vitals,
          charges,
          payments: [],
          createdBy: ctx.user.id,
        },
      ],
      { session },
    );

    if (!isGovt) {
      const { due } = tokenTotals(doc);
      if (due > 0) {
        const method = input.payment.method;
        if (method === 'credit') {
          await takePayment(ctx, doc, due, 'credit', session);
        } else {
          const paid = Math.min(rs(input.payment.amount ?? due), due);
          await takePayment(ctx, doc, paid, method, session);
          // Short payment: the rest goes to the khata (CareFlow's "pay later").
          if (due - paid > 0) await takePayment(ctx, doc, due - paid, 'credit', session);
        }
      }
    }
    await doc.save({ session });
    await syncTokenEarnings(ctx, doc, session);
    await syncTokenClaim(ctx, doc, session);
    await createOrdersForToken(ctx, doc, session);
    return doc;
  });

  await writeAudit(ctx, {
    action: 'token.create',
    entity: 'Token',
    entityId: String(token._id),
    entityLabel: `Token #${padToken(token.tokenNumber)} · ${patientDisplayName(patient)}`,
    newValue: { totals: tokenTotals(token), payer: token.payer.type },
  });
  return token;
}

export async function loadToken(ctx: ApiContext, id: string, session?: ClientSession) {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid token.');
  const token = await Token.findOne({ _id: id, businessId: ctx.businessId, branchId: ctx.branchId }).session(session ?? null);
  if (!token) throw new ApiError(404, 'Token not found.');
  return token;
}

export const statusSchema = z.object({ status: z.enum(TOKEN_STATUSES) });

export async function changeStatus(ctx: ApiContext, id: string, status: TokenStatus) {
  const token = await loadToken(ctx, id);
  if (status === 'cancelled') throw new ApiError(400, 'Use Cancel & Refund to cancel a token.');
  if (!STATUS_FLOW[token.status].includes(status)) {
    throw new ApiError(400, `Can't move a ${token.status} token to ${status}.`);
  }
  const before = token.status;
  token.status = status;
  const now = new Date();
  if (status === 'called') token.times.calledAt = now;
  if (status === 'with_doctor') token.times.startedAt = now;
  if (status === 'done') token.times.completedAt = now;
  await token.save();
  // A checked-in appointment follows its token.
  if (status === 'done') {
    await Appointment.updateMany({ businessId: ctx.businessId, tokenId: token._id, status: 'checked_in' }, { $set: { status: 'completed' } });
  }
  if (before === 'done' || before === 'skipped') {
    await writeAudit(ctx, {
      action: 'token.reopen',
      entity: 'Token',
      entityId: String(token._id),
      entityLabel: `Token #${padToken(token.tokenNumber)}`,
      oldValue: before,
      newValue: status,
    });
  }
  return token;
}

export const addChargeSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('service'),
    serviceId: oid,
    discount: money.default(0),
    payment: z.object({ method: receiveMethod, amount: money.optional() }).optional(),
  }),
  z.object({
    kind: z.literal('pharmacy'),
    amount: money.refine((v) => v > 0, 'must be more than 0'),
    discount: money.default(0),
    note: z.string().trim().max(120).optional(),
    payment: z.object({ method: receiveMethod, amount: money.optional() }).optional(),
  }),
]);

/** Tests/services or a pharmacy amount added to the SAME token bill (handover 6.2). */
export async function addCharge(ctx: ApiContext, id: string, input: z.infer<typeof addChargeSchema>) {
  const result = await withTransaction(async (session) => {
    const token = await loadToken(ctx, id, session);
    if (token.status === 'cancelled') throw new ApiError(400, 'This token is cancelled.');
    const payerShare = token.payer.type === 'govt_card' || token.payer.type === 'panel' ? ('scheme' as const) : ('patient' as const);
    const panel = token.payer.type === 'panel' ? await loadPanel(ctx, String(token.payer.payerId), 'opd', session) : null;
    let line: Partial<ChargeLineDoc>;
    if (input.kind === 'service') {
      const svc = await Service.findOne({ _id: input.serviceId, businessId: ctx.businessId, isActive: true })
        .session(session ?? null)
        .lean();
      if (!svc) throw new ApiError(404, 'Test/service not found.');
      const discount = payerShare === 'scheme' ? 0 : rs(input.discount);
      checkDiscount(ctx, svc.price, discount, svc.name);
      line = {
        kind: 'service',
        serviceId: svc._id,
        label: svc.name,
        doctorId: svc.earningDoctorId,
        price: panel ? panelPrice(svc.price, String(svc._id), panel) : rs(svc.price),
        discount,
        payerShare,
        status: svc.category === 'lab' || svc.category === 'radiology' ? 'pending' : undefined,
      };
    } else {
      const discount = payerShare === 'scheme' ? 0 : rs(input.discount);
      checkDiscount(ctx, rs(input.amount), discount, 'Pharmacy');
      line = {
        kind: 'pharmacy',
        label: input.note ? `Pharmacy: ${input.note}` : 'Pharmacy',
        price: rs(input.amount),
        discount,
        payerShare,
      };
    }
    if (panel) line.coPay = coPayOf(rs(line.price ?? 0), panel.coPayPercent);
    token.charges.push({ ...line, refunds: [], addedBy: ctx.user.id, addedAt: new Date() } as never);

    if ((payerShare === 'patient' || panel) && input.payment) {
      const { due } = tokenTotals(token);
      const paid = Math.min(rs(input.payment.amount ?? due), due);
      if (input.payment.method === 'credit') await takePayment(ctx, token, due, 'credit', session);
      else await takePayment(ctx, token, paid, input.payment.method, session);
    }
    await token.save({ session });
    await syncTokenEarnings(ctx, token, session);
    await syncTokenClaim(ctx, token, session);
    await createOrdersForToken(ctx, token, session);
    return { token, line };
  });
  await writeAudit(ctx, {
    action: 'token.add_charge',
    entity: 'Token',
    entityId: String(result.token._id),
    entityLabel: `Token #${padToken(result.token.tokenNumber)}`,
    newValue: { label: result.line.label, price: result.line.price, discount: result.line.discount },
  });
  return result.token;
}

export const paySchema = z.object({ method: receiveMethod, amount: money.optional() });

/** Collect what is still due on the token (lines added after the first payment). */
export async function collectDue(ctx: ApiContext, id: string, input: z.infer<typeof paySchema>) {
  return withTransaction(async (session) => {
    const token = await loadToken(ctx, id, session);
    if (token.status === 'cancelled') throw new ApiError(400, 'This token is cancelled.');
    const { due } = tokenTotals(token);
    if (due <= 0) throw new ApiError(400, 'Nothing is due on this token.');
    const amount = Math.min(rs(input.amount ?? due), due);
    if (amount <= 0) throw new ApiError(400, 'Enter an amount.');
    await takePayment(ctx, token, amount, input.method, session);
    await token.save({ session });
    return token;
  });
}

export const refundSchema = z.object({
  lineId: oid,
  amount: money.refine((v) => v >= 1, 'must be at least 1'),
  /** cash/easypaisa/jazzcash = money handed back; credit = taken off the khata. */
  method: z.enum(['cash', 'easypaisa', 'jazzcash', 'credit']),
  reason: z.string().trim().min(3, 'write a reason').max(200),
});

/** Gives money back on one line (consultation, a test, pharmacy). Needs `canRefund`. */
export async function refundLine(ctx: ApiContext, id: string, input: z.infer<typeof refundSchema>) {
  ctx.require('canRefund');
  if (input.method !== 'credit') checkRefundLimit(ctx, rs(input.amount));
  const result = await withTransaction(async (session) => {
    const token = await loadToken(ctx, id, session);
    const line = token.charges.find((l) => String(l._id) === input.lineId);
    if (!line) throw new ApiError(404, 'Charge line not found.');
    const amount = rs(input.amount);
    if (amount > lineRefundable(line)) {
      throw new ApiError(400, `Only Rs. ${lineRefundable(line)} can be refunded on this line.`);
    }
    if (line.payerShare === 'patient') {
      const totals = tokenTotals(token);
      if (input.method === 'credit') {
        if (amount > totals.onCredit) throw new ApiError(400, `Only Rs. ${totals.onCredit} of this bill is on the khata.`);
      } else if (amount > totals.paidNet) {
        throw new ApiError(400, `Only Rs. ${Math.max(0, totals.paidNet)} was received on this token.`);
      }
    }
    line.refunds.push({
      amount,
      method: input.method,
      reason: input.reason,
      at: new Date(),
      by: ctx.user.id,
      byName: ctx.user.name,
    } as never);

    if (line.payerShare === 'patient') {
      if (input.method === 'credit') {
        // Take it off the khata: a negative credit payment keeps tokenTotals right.
        token.payments.push({ amount: -amount, method: 'credit', at: new Date(), by: ctx.user.id, byName: ctx.user.name } as never);
        await Patient.updateOne(
          { _id: token.patientId, businessId: ctx.businessId },
          { $inc: { 'credit.currentBalance': -amount } },
          { session },
        );
      }
      await recordCash(
        ctx,
        {
          direction: 'out',
          amount,
          method: input.method,
          category: input.method === 'credit' ? 'credit' : 'opd',
          kind: `opd_refund_${line.kind}`,
          source: { model: 'Token', id: token._id, label: `Token #${padToken(token.tokenNumber)} (${token.date})` },
          patientId: token.patientId,
          doctorId: line.doctorId ?? token.doctorId,
          departmentId: token.departmentId,
          note: input.reason,
        },
        session,
      );
    }
    await token.save({ session });
    await syncTokenEarnings(ctx, token, session);
    await syncTokenClaim(ctx, token, session);
    if (lineRefundable(line) === 0) await cancelOrders(ctx, token._id, [line._id], session);
    return { token, line };
  });
  await writeAudit(ctx, {
    action: 'token.refund',
    entity: 'Token',
    entityId: String(result.token._id),
    entityLabel: `Token #${padToken(result.token.tokenNumber)} · ${result.line.label}`,
    newValue: { amount: input.amount, method: input.method },
    reason: input.reason,
  });
  return result.token;
}

export const cancelSchema = z.object({
  reason: z.string().trim().min(3, 'write a reason').max(200),
  refundMethod: z.enum(['cash', 'easypaisa', 'jazzcash']).default('cash'),
});

/**
 * Cancel & refund the whole token (handover 6.2). Soft: the token stays, marked
 * cancelled with who/why. Money received goes back by `refundMethod`; anything
 * that was put on the khata is taken off it.
 */
export async function cancelToken(ctx: ApiContext, id: string, input: z.infer<typeof cancelSchema>) {
  ctx.require('canCancelToken');
  const result = await withTransaction(async (session) => {
    const token = await loadToken(ctx, id, session);
    if (token.status === 'cancelled') throw new ApiError(400, 'Already cancelled.');
    const before = tokenTotals(token);
    let cashLeft = Math.max(0, before.paidNet);
    let creditLeft = Math.max(0, before.onCredit);
    let cashBack = 0;
    let creditBack = 0;

    for (const line of token.charges) {
      let left = lineRefundable(line);
      if (left <= 0) continue;
      if (line.payerShare === 'scheme') {
        line.refunds.push({ amount: left, method: 'credit', reason: `Cancelled: ${input.reason}`, at: new Date(), by: ctx.user.id, byName: ctx.user.name } as never);
        continue;
      }
      const fromCash = Math.min(left, cashLeft);
      if (fromCash > 0) {
        line.refunds.push({ amount: fromCash, method: input.refundMethod, reason: `Cancelled: ${input.reason}`, at: new Date(), by: ctx.user.id, byName: ctx.user.name } as never);
        cashLeft -= fromCash;
        cashBack += fromCash;
        left -= fromCash;
      }
      const fromCredit = Math.min(left, creditLeft);
      if (fromCredit > 0) {
        line.refunds.push({ amount: fromCredit, method: 'credit', reason: `Cancelled: ${input.reason}`, at: new Date(), by: ctx.user.id, byName: ctx.user.name } as never);
        creditLeft -= fromCredit;
        creditBack += fromCredit;
        left -= fromCredit;
      }
      // Whatever is left was never paid nor on khata (due): waive it with a zero-cash refund record.
      if (left > 0) {
        line.refunds.push({ amount: left, method: 'credit', reason: `Cancelled (unpaid): ${input.reason}`, at: new Date(), by: ctx.user.id, byName: ctx.user.name } as never);
      }
    }

    const source = { model: 'Token', id: token._id, label: `Token #${padToken(token.tokenNumber)} (${token.date})` };
    if (cashBack > 0) {
      checkRefundLimit(ctx, cashBack);
      await recordCash(ctx, { direction: 'out', amount: cashBack, method: input.refundMethod, category: 'opd', kind: 'opd_cancel_refund', source, patientId: token.patientId, doctorId: token.doctorId, departmentId: token.departmentId, note: input.reason }, session);
    }
    if (creditBack > 0) {
      token.payments.push({ amount: -creditBack, method: 'credit', at: new Date(), by: ctx.user.id, byName: ctx.user.name } as never);
      await Patient.updateOne({ _id: token.patientId, businessId: ctx.businessId }, { $inc: { 'credit.currentBalance': -creditBack } }, { session });
      await recordCash(ctx, { direction: 'out', amount: creditBack, method: 'credit', category: 'credit', kind: 'opd_cancel_credit', source, patientId: token.patientId, note: input.reason }, session);
    }

    token.status = 'cancelled';
    token.cancel = { at: new Date(), by: ctx.user.id, reason: input.reason };
    await token.save({ session });
    await syncTokenEarnings(ctx, token, session);
    await syncTokenClaim(ctx, token, session);
    await cancelOrders(ctx, token._id, 'all', session);
    await Appointment.updateMany(
      { businessId: ctx.businessId, tokenId: token._id, status: { $in: ['checked_in', 'completed'] } },
      { $set: { status: 'cancelled', cancelReason: `Token cancelled: ${input.reason}` } },
      { session },
    );
    return { token, cashBack, creditBack };
  });
  await writeAudit(ctx, {
    action: 'token.cancel',
    entity: 'Token',
    entityId: String(result.token._id),
    entityLabel: `Token #${padToken(result.token.tokenNumber)}`,
    newValue: { cashBack: result.cashBack, creditBack: result.creditBack, method: input.refundMethod },
    reason: input.reason,
  });
  return result.token;
}

/** Shape sent to the screens: token + names + totals. */
export async function serializeTokens(ctx: ApiContext, tokens: TokenDoc[]) {
  const doctorIds = [...new Set(tokens.flatMap((t) => [t.doctorId, t.orderedByDoctorId, ...t.charges.map((c) => c.doctorId)]).filter(Boolean).map(String))];
  const deptIds = [...new Set(tokens.map((t) => t.departmentId).filter(Boolean).map(String))];
  const [doctors, depts] = await Promise.all([
    Doctor.find({ _id: { $in: doctorIds }, businessId: ctx.businessId }).select('name room avatar').lean(),
    Department.find({ _id: { $in: deptIds }, businessId: ctx.businessId }).select('name').lean(),
  ]);
  const docMap = new Map(doctors.map((d) => [String(d._id), d]));
  const deptMap = new Map(depts.map((d) => [String(d._id), d.name]));
  return tokens.map((t) => {
    const plain = (typeof (t as { toObject?: () => TokenDoc }).toObject === 'function'
      ? (t as unknown as { toObject: () => TokenDoc }).toObject()
      : t) as TokenDoc;
    const doctor = plain.doctorId ? docMap.get(String(plain.doctorId)) : undefined;
    const orderedBy = plain.orderedByDoctorId ? docMap.get(String(plain.orderedByDoctorId)) : undefined;
    return {
      ...plain,
      orderedBy: orderedBy ? { id: String(orderedBy._id), name: orderedBy.name } : null,
      doctor: doctor ? { id: String(doctor._id), name: doctor.name, room: doctor.room ?? null, avatar: doctor.avatar ?? null } : null,
      departmentName: plain.departmentId ? (deptMap.get(String(plain.departmentId)) ?? null) : null,
      charges: plain.charges.map((c) => ({ ...c, net: lineNet(c), refundable: lineRefundable(c) })),
      totals: tokenTotals(plain),
    };
  });
}
