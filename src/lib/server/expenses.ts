import 'server-only';
import mongoose from 'mongoose';
import { z } from 'zod';
import { ApiError, type ApiContext } from './api';
import { writeAudit } from './audit';
import { recordCash } from './ledger';
import { withTransaction } from './tx';
import { Expense } from '@/models/Expense';
import { pkDate } from '@/lib/tz';
import { rs, type PaymentMethod } from '@/lib/money';

export const expenseInput = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  category: z.string().trim().min(2).max(60),
  amount: z.coerce.number().min(1).max(100_000_000),
  method: z.enum(['cash', 'easypaisa', 'jazzcash', 'bank', 'cheque']),
  paidTo: z.string().trim().max(100).optional(),
  description: z.string().trim().max(300).optional(),
});

const source = (e: { _id: mongoose.Types.ObjectId; category: string }) => ({ model: 'Expense', id: e._id, label: `Expense: ${e.category}` });

export async function listExpenses(ctx: ApiContext, from: string, to: string) {
  return Expense.find({ businessId: ctx.businessId, branchId: ctx.branchId, isDeleted: false, date: { $gte: from, $lte: to } })
    .sort({ date: -1, createdAt: -1 })
    .lean();
}

export async function createExpense(ctx: ApiContext, input: z.infer<typeof expenseInput>) {
  if (input.date > pkDate()) throw new ApiError(400, 'An expense cannot be in the future.');
  const exp = await withTransaction(async (session) => {
    const [doc] = await Expense.create(
      [{ businessId: ctx.businessId, branchId: ctx.branchId, ...input, amount: rs(input.amount), createdBy: ctx.user.id, createdByName: ctx.user.name }],
      { session },
    );
    await recordCash(ctx, { direction: 'out', amount: doc.amount, method: doc.method as PaymentMethod, category: 'expense', kind: 'expense', source: source(doc), note: doc.description }, session);
    return doc;
  });
  await writeAudit(ctx, { action: 'expense.create', entity: 'Expense', entityId: String(exp._id), entityLabel: `${exp.category} · Rs. ${exp.amount}`, newValue: input });
  return exp;
}

/**
 * Edit = reverse the old ledger row and write a new one, so cash totals and the
 * shift stay right. Old rows are never changed (handover 3.4).
 */
export async function updateExpense(ctx: ApiContext, id: string, input: z.infer<typeof expenseInput>) {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid expense.');
  const result = await withTransaction(async (session) => {
    const exp = await Expense.findOne({ _id: id, businessId: ctx.businessId, branchId: ctx.branchId, isDeleted: false }).session(session ?? null);
    if (!exp) throw new ApiError(404, 'Expense not found.');
    const before = exp.toObject();
    await reverse(ctx, exp, 'expense_edit_reversal', session);
    exp.set({ ...input, amount: rs(input.amount) });
    await exp.save({ session });
    await recordCash(ctx, { direction: 'out', amount: exp.amount, method: exp.method as PaymentMethod, category: 'expense', kind: 'expense', source: source(exp), note: exp.description }, session);
    return { exp, before };
  });
  await writeAudit(ctx, {
    action: 'expense.update',
    entity: 'Expense',
    entityId: String(result.exp._id),
    entityLabel: `${result.exp.category} · Rs. ${result.exp.amount}`,
    oldValue: { date: result.before.date, category: result.before.category, amount: result.before.amount, method: result.before.method },
    newValue: input,
  });
  return result.exp;
}

async function reverse(ctx: ApiContext, exp: { _id: mongoose.Types.ObjectId; amount: number; method: string; category: string }, kind: string, session?: mongoose.ClientSession) {
  // Money comes back "in" (same method) to cancel the original "out".
  await recordCash(ctx, { direction: 'in', amount: exp.amount, method: exp.method as PaymentMethod, category: 'expense', kind, source: source(exp) }, session);
}

export async function deleteExpense(ctx: ApiContext, id: string, reason: string) {
  ctx.require('canDelete');
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid expense.');
  if (reason.trim().length < 3) throw new ApiError(400, 'Write a reason.');
  const exp = await withTransaction(async (session) => {
    const doc = await Expense.findOne({ _id: id, businessId: ctx.businessId, branchId: ctx.branchId, isDeleted: false }).session(session ?? null);
    if (!doc) throw new ApiError(404, 'Expense not found.');
    await reverse(ctx, doc, 'expense_delete_reversal', session);
    doc.isDeleted = true;
    doc.deletedReason = reason;
    await doc.save({ session });
    return doc;
  });
  await writeAudit(ctx, { action: 'expense.delete', entity: 'Expense', entityId: String(exp._id), entityLabel: `${exp.category} · Rs. ${exp.amount}`, reason });
  return { ok: true };
}

/** Expense split by category for a date range (deleted ones excluded). */
export async function expenseTotalsByCategory(ctx: ApiContext, from: string, to: string) {
  const rows = await Expense.aggregate<{ _id: string; amount: number; count: number }>([
    { $match: { businessId: ctx.businessId, branchId: ctx.branchId, isDeleted: false, date: { $gte: from, $lte: to } } },
    { $group: { _id: '$category', amount: { $sum: '$amount' }, count: { $sum: 1 } } },
    { $sort: { amount: -1 } },
  ]);
  return rows.map((r) => ({ category: r._id, amount: r.amount, count: r.count }));
}
