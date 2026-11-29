import 'server-only';
import mongoose, { type ClientSession } from 'mongoose';
import { z } from 'zod';
import { ApiError, type ApiContext } from './api';
import { writeAudit } from './audit';
import { nextSequence } from './sequence';
import { CashShift, type CashShiftDoc, type ShiftTotals } from '@/models/CashShift';
import { CashTransaction } from '@/models/CashTransaction';
import { rs } from '@/lib/money';

export const SHIFT_SEQ = 'cash_shift';
/** Roles that may approve a short/over (handover 6.12, decisions). */
export const APPROVER_ROLES = ['owner', 'manager', 'accountant'];

export async function openShiftOf(ctx: Pick<ApiContext, 'businessId' | 'user'>, session?: ClientSession) {
  return CashShift.findOne({ businessId: ctx.businessId, userId: ctx.user.id, status: 'open' }).session(session ?? null).lean();
}

/**
 * Shift to tag a new ledger row with. With `requireCashShift` on, money cannot be
 * taken without an open shift (credit/khata rows are not money, so they pass).
 */
export async function shiftForEntry(
  ctx: Pick<ApiContext, 'businessId' | 'user' | 'business'>,
  method: string,
  session?: ClientSession,
): Promise<mongoose.Types.ObjectId | undefined> {
  const shift = await openShiftOf(ctx, session);
  if (shift) return shift._id;
  if (ctx.business?.settings?.requireCashShift && method !== 'credit') {
    throw new ApiError(400, 'Open your cash shift first (Cash Shifts).');
  }
  return undefined;
}

/** Live totals of a shift from the ledger. "Cash" is method cash only. */
export async function shiftTotals(shift: Pick<CashShiftDoc, '_id' | 'openingFloat'>): Promise<ShiftTotals & { expectedCash: number }> {
  const rows = await CashTransaction.aggregate<{ _id: { d: string; m: string; c: string }; amount: number; n: number }>([
    { $match: { shiftId: shift._id } },
    { $group: { _id: { d: '$direction', m: '$method', c: '$category' }, amount: { $sum: '$amount' }, n: { $sum: 1 } } },
  ]);
  const byMethodMap = new Map<string, { in: number; out: number }>();
  const byCatMap = new Map<string, { in: number; out: number }>();
  for (const r of rows) {
    const m = byMethodMap.get(r._id.m) ?? { in: 0, out: 0 };
    const c = byCatMap.get(r._id.c) ?? { in: 0, out: 0 };
    m[r._id.d === 'in' ? 'in' : 'out'] += r.amount;
    c[r._id.d === 'in' ? 'in' : 'out'] += r.amount;
    byMethodMap.set(r._id.m, m);
    byCatMap.set(r._id.c, c);
  }
  const cash = byMethodMap.get('cash') ?? { in: 0, out: 0 };
  return {
    cashIn: cash.in,
    cashOut: cash.out,
    byMethod: [...byMethodMap.entries()].map(([method, v]) => ({ method, ...v })),
    byCategory: [...byCatMap.entries()].map(([category, v]) => ({ category, ...v })),
    entries: rows.reduce((s, r) => s + r.n, 0),
    expectedCash: rs(shift.openingFloat) + cash.in - cash.out,
  };
}

export const openSchema = z.object({ openingFloat: z.coerce.number().min(0).max(10_000_000).default(0) });

export async function openShift(ctx: ApiContext, input: z.infer<typeof openSchema>) {
  if (await openShiftOf(ctx)) throw new ApiError(400, 'You already have an open shift.');
  const shift = await CashShift.create({
    businessId: ctx.businessId,
    branchId: ctx.branchId,
    shiftNumber: await nextSequence(ctx.businessId, SHIFT_SEQ),
    userId: ctx.user.id,
    userName: ctx.user.name,
    openingFloat: rs(input.openingFloat),
  });
  await writeAudit(ctx, { action: 'shift.open', entity: 'CashShift', entityId: String(shift._id), entityLabel: `Shift #${shift.shiftNumber}`, newValue: { float: shift.openingFloat } });
  return shift;
}

export const closeSchema = z.object({
  countedCash: z.coerce.number().min(0).max(100_000_000),
  note: z.string().trim().max(300).optional(),
});

export async function closeShift(ctx: ApiContext, input: z.infer<typeof closeSchema>) {
  const open = await openShiftOf(ctx);
  if (!open) throw new ApiError(400, 'You have no open shift.');
  const totals = await shiftTotals(open);
  const counted = rs(input.countedCash);
  const difference = counted - totals.expectedCash;
  if (difference !== 0 && !(input.note && input.note.length >= 3)) {
    throw new ApiError(400, `Cash is ${difference < 0 ? 'short' : 'over'} by Rs. ${Math.abs(difference)}. Write a note to close.`);
  }
  const { expectedCash, ...frozen } = totals;
  const shift = await CashShift.findOneAndUpdate(
    { _id: open._id, status: 'open' },
    {
      $set: {
        status: 'closed',
        closedAt: new Date(),
        expectedCash,
        countedCash: counted,
        difference,
        closeNote: input.note,
        totals: frozen,
        'approval.status': difference === 0 ? 'not_needed' : 'pending',
      },
    },
    { new: true },
  ).lean();
  if (!shift) throw new ApiError(409, 'Shift was already closed.');
  await writeAudit(ctx, {
    action: difference === 0 ? 'shift.close' : 'shift.close_difference',
    entity: 'CashShift',
    entityId: String(shift._id),
    entityLabel: `Shift #${shift.shiftNumber} · ${shift.userName}`,
    newValue: { expectedCash, counted, difference },
    reason: input.note,
  });
  return shift;
}

export const approveSchema = z.object({ note: z.string().trim().max(300).optional() });

export async function approveShift(ctx: ApiContext, id: string, input: z.infer<typeof approveSchema>) {
  if (!APPROVER_ROLES.includes(ctx.user.role)) throw new ApiError(403, 'Only the owner, manager or accountant can approve.');
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid shift.');
  const shift = await CashShift.findOne({ _id: id, businessId: ctx.businessId });
  if (!shift) throw new ApiError(404, 'Shift not found.');
  if (shift.userId.equals(ctx.user.id)) throw new ApiError(403, 'Someone else must approve your own shift.');
  if (shift.approval.status !== 'pending') throw new ApiError(400, 'Nothing to approve on this shift.');
  shift.approval = { status: 'approved', by: ctx.user.id, byName: ctx.user.name, at: new Date(), note: input.note };
  await shift.save();
  await writeAudit(ctx, {
    action: 'shift.approve',
    entity: 'CashShift',
    entityId: String(shift._id),
    entityLabel: `Shift #${shift.shiftNumber} · ${shift.userName}`,
    newValue: { difference: shift.difference },
    reason: input.note,
  });
  return shift;
}

/** My shift (open or last) with live totals, plus the branch's recent shifts for approvers. */
export async function shiftOverview(ctx: ApiContext) {
  const mine = (await openShiftOf(ctx)) ?? null;
  const live = mine ? await shiftTotals(mine) : null;
  const canApprove = APPROVER_ROLES.includes(ctx.user.role);
  const filter = canApprove ? { businessId: ctx.businessId, branchId: ctx.branchId } : { businessId: ctx.businessId, userId: ctx.user.id };
  const recent = await CashShift.find(filter).sort({ openedAt: -1 }).limit(40).lean();
  // Live expected cash for other people's open shifts too.
  const withLive = await Promise.all(
    recent.map(async (s) => (s.status === 'open' ? { ...s, live: await shiftTotals(s) } : { ...s, live: null })),
  );
  return { mine, live, canApprove, shifts: withLive };
}

export async function shiftDetail(ctx: ApiContext, id: string) {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid shift.');
  const shift = await CashShift.findOne({ _id: id, businessId: ctx.businessId }).lean();
  if (!shift) throw new ApiError(404, 'Shift not found.');
  if (!shift.userId.equals(ctx.user.id) && !APPROVER_ROLES.includes(ctx.user.role)) throw new ApiError(403, 'Not your shift.');
  const totals = shift.status === 'open' ? await shiftTotals(shift) : { ...(shift.totals as ShiftTotals), expectedCash: shift.expectedCash ?? 0 };
  return { shift, totals };
}
