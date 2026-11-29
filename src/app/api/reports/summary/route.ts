import { ApiError, withApi } from '@/lib/server/api';
import { CashTransaction } from '@/models/CashTransaction';
import { Token } from '@/models/Token';
import { Appointment } from '@/models/Appointment';
import { DiagnosticOrder } from '@/models/DiagnosticOrder';
import { CashShift } from '@/models/CashShift';
import { User } from '@/models/User';
import { expenseTotalsByCategory } from '@/lib/server/expenses';
import { pkDate, pkDayRange } from '@/lib/tz';

const isDate = (v: string | null): v is string => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v));

/**
 * Daily Summary (handover 6.15): money in/out by department and method from the
 * ledger, per cashier, credit given, expenses, OPD/lab/appointment activity and
 * shift status. Needs canViewReports.
 */
export const GET = withApi({ module: 'reports', permission: 'canViewReports' }, async (req, ctx) => {
  const u = new URL(req.url).searchParams;
  const from = isDate(u.get('from')) ? u.get('from')! : pkDate();
  const to = isDate(u.get('to')) ? u.get('to')! : from;
  if (to < from) throw new ApiError(400, '"To" is before "from".');
  const start = pkDayRange(from).start;
  const end = pkDayRange(to).end;
  const base = { businessId: ctx.businessId, branchId: ctx.branchId };

  const [ledger, byUser, tokens, appts, labs, shifts, expenses] = await Promise.all([
    CashTransaction.aggregate<{ _id: { d: string; m: string; c: string }; amount: number; n: number }>([
      { $match: { ...base, at: { $gte: start, $lte: end } } },
      { $group: { _id: { d: '$direction', m: '$method', c: '$category' }, amount: { $sum: '$amount' }, n: { $sum: 1 } } },
    ]),
    CashTransaction.aggregate<{ _id: { u: string; d: string }; amount: number }>([
      { $match: { ...base, at: { $gte: start, $lte: end }, method: { $ne: 'credit' }, category: { $ne: 'expense' } } },
      { $group: { _id: { u: '$userId', d: '$direction' }, amount: { $sum: '$amount' } } },
    ]),
    Token.aggregate<{ _id: { s: string; t: string; p: string }; n: number }>([
      { $match: { ...base, date: { $gte: from, $lte: to } } },
      { $group: { _id: { s: '$status', t: '$type', p: '$payer.type' }, n: { $sum: 1 } } },
    ]),
    Appointment.aggregate<{ _id: string; n: number }>([{ $match: { ...base, date: { $gte: from, $lte: to } } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    DiagnosticOrder.aggregate<{ _id: string; n: number }>([{ $match: { ...base, createdAt: { $gte: start, $lte: end } } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    CashShift.find({ ...base, $or: [{ status: 'open' }, { openedAt: { $gte: start, $lte: end } }] }).sort({ openedAt: -1 }).lean(),
    expenseTotalsByCategory(ctx, from, to),
  ]);

  // Money by department (category) and by method.
  const cats = new Map<string, { in: number; out: number }>();
  const methods = new Map<string, { in: number; out: number }>();
  for (const r of ledger) {
    const side = r._id.d === 'in' ? 'in' : 'out';
    // Khata rows are not money; they are reported separately.
    if (r._id.m !== 'credit') {
      const c = cats.get(r._id.c) ?? { in: 0, out: 0 };
      c[side] += r.amount;
      cats.set(r._id.c, c);
    }
    const m = methods.get(r._id.m) ?? { in: 0, out: 0 };
    m[side] += r.amount;
    methods.set(r._id.m, m);
  }
  const money = [...methods.entries()].filter(([m]) => m !== 'credit');
  const totalIn = money.reduce((s, [, v]) => s + v.in, 0);
  const totalOut = money.reduce((s, [, v]) => s + v.out, 0);
  const credit = methods.get('credit') ?? { in: 0, out: 0 };
  const expenseTotal = expenses.reduce((s, e) => s + e.amount, 0);

  const userIds = [...new Set(byUser.map((r) => r._id.u))];
  const names = new Map((await User.find({ _id: { $in: userIds } }).select('name role').lean()).map((x) => [String(x._id), { name: x.name, role: x.role }]));
  const cashiers = new Map<string, { name: string; role: string; in: number; out: number }>();
  for (const r of byUser) {
    const key = String(r._id.u);
    const c = cashiers.get(key) ?? { ...(names.get(key) ?? { name: 'Unknown', role: '' }), in: 0, out: 0 };
    c[r._id.d === 'in' ? 'in' : 'out'] += r.amount;
    cashiers.set(key, c);
  }

  const tokenCount = (pred: (k: { s: string; t: string; p: string }) => boolean) => tokens.filter((t) => pred(t._id)).reduce((s, t) => s + t.n, 0);

  return {
    from,
    to,
    totals: { in: totalIn, out: totalOut, net: totalIn - totalOut, creditGiven: credit.in, creditCleared: credit.out, expenses: expenseTotal },
    byDepartment: [...cats.entries()].map(([category, v]) => ({ category, ...v, net: v.in - v.out })).sort((a, b) => b.in - a.in),
    byMethod: [...methods.entries()].map(([method, v]) => ({ method, ...v, net: v.in - v.out })),
    cashiers: [...cashiers.values()].map((c) => ({ ...c, net: c.in - c.out })).sort((a, b) => b.net - a.net),
    activity: {
      tokens: tokenCount((k) => k.s !== 'cancelled'),
      tokensDone: tokenCount((k) => k.s === 'done'),
      tokensCancelled: tokenCount((k) => k.s === 'cancelled'),
      govtCard: tokenCount((k) => k.s !== 'cancelled' && k.p === 'govt_card'),
      emergencyTokens: tokenCount((k) => k.s !== 'cancelled' && k.t === 'emergency'),
      appointments: Object.fromEntries(appts.map((a) => [a._id, a.n])),
      labOrders: Object.fromEntries(labs.map((l) => [l._id, l.n])),
    },
    expenses,
    shifts: shifts.map((s) => ({
      _id: String(s._id),
      shiftNumber: s.shiftNumber,
      userName: s.userName,
      status: s.status,
      openedAt: s.openedAt,
      closedAt: s.closedAt,
      difference: s.difference,
      approval: s.approval?.status,
    })),
  };
});
