import { z } from 'zod';
import { parseBody, withApi } from '@/lib/server/api';
import { deleteExpense, expenseInput, updateExpense } from '@/lib/server/expenses';

const roles = ['owner', 'manager', 'accountant'] as const;

/** Edit / delete: owner, manager or accountant only; both are audit logged. */
export const PATCH = withApi({ module: 'expenses', roles: [...roles] }, async (req, ctx, params) => updateExpense(ctx, params.id, await parseBody(req, expenseInput)));

export const DELETE = withApi({ module: 'expenses', roles: [...roles] }, async (req, ctx, params) => {
  const { reason } = await parseBody(req, z.object({ reason: z.string().trim().min(3, 'write a reason').max(200) }));
  return deleteExpense(ctx, params.id, reason);
});
