import { parseBody, withApi } from '@/lib/server/api';
import { createExpense, expenseInput, listExpenses } from '@/lib/server/expenses';
import { pkDate } from '@/lib/tz';

const isDate = (v: string | null): v is string => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v));

export const GET = withApi({ module: 'expenses' }, async (req, ctx) => {
  const u = new URL(req.url).searchParams;
  const from = isDate(u.get('from')) ? u.get('from')! : pkDate();
  const to = isDate(u.get('to')) ? u.get('to')! : from;
  return listExpenses(ctx, from, to);
});

export const POST = withApi({ module: 'expenses' }, async (req, ctx) => createExpense(ctx, await parseBody(req, expenseInput)));
