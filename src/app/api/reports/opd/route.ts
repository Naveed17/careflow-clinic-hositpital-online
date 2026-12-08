import { ApiError, withApi } from '@/lib/server/api';
import { Token } from '@/models/Token';
import { Doctor } from '@/models/Doctor';
import { Department } from '@/models/Department';
import { CashTransaction } from '@/models/CashTransaction';
import { Service } from '@/models/Service';
import { DoctorEarning } from '@/models/DoctorEarning';
import { lineNet, lineRefunded, tokenTotals, padToken } from '@/lib/opd';
import { pkDate, pkDayRange } from '@/lib/tz';

const isDate = (v: string | null): v is string => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v));

/**
 * OPD report (handover 6.15): tokens, billed, discounts, refunds, govt-card due,
 * by doctor / department / service / referrer, claims list, and money by method
 * from the cash ledger. Needs the tokens module and canViewReports.
 */
export const GET = withApi({ module: 'tokens', permission: 'canViewReports' }, async (req, ctx) => {
  const url = new URL(req.url);
  const from = isDate(url.searchParams.get('from')) ? url.searchParams.get('from')! : pkDate();
  const to = isDate(url.searchParams.get('to')) ? url.searchParams.get('to')! : from;
  if (to < from) throw new ApiError(400, '"To" is before "from".');
  const days = (new Date(to).getTime() - new Date(from).getTime()) / 86_400_000;
  if (days > 92) throw new ApiError(400, 'Pick at most 3 months.');

  const tokens = await Token.find({ businessId: ctx.businessId, branchId: ctx.branchId, date: { $gte: from, $lte: to } })
    .sort({ date: 1, tokenNumber: 1 })
    .lean();
  const doctorIds = [...new Set(tokens.flatMap((t) => [t.doctorId, t.orderedByDoctorId, ...t.charges.map((c) => c.doctorId)]).filter(Boolean).map(String))];
  // Lab / X-Ray tests, to credit each one to the doctor who referred it.
  const svcIds = [...new Set(tokens.flatMap((t) => t.charges.map((c) => c.serviceId)).filter(Boolean).map(String))];
  const svcCat = new Map((await Service.find({ _id: { $in: svcIds }, businessId: ctx.businessId }).select('category').lean()).map((s) => [String(s._id), s.category]));
  const deptIds = [...new Set(tokens.map((t) => t.departmentId).filter(Boolean).map(String))];
  const [doctors, depts] = await Promise.all([
    Doctor.find({ _id: { $in: doctorIds } }).select('name').lean(),
    Department.find({ _id: { $in: deptIds } }).select('name').lean(),
  ]);
  const docName = new Map(doctors.map((d) => [String(d._id), d.name]));
  const deptName = new Map(depts.map((d) => [String(d._id), d.name]));

  const summary = { tokens: 0, cancelled: 0, billed: 0, discount: 0, refunded: 0, patientNet: 0, schemeDue: 0, onCredit: 0, govtTokens: 0 };
  const byType: Record<string, number> = {};
  type Row = { name: string; tokens: number; consultation: number; tests: number; pharmacy: number; total: number };
  const blank = (name: string): Row => ({ name, tokens: 0, consultation: 0, tests: 0, pharmacy: 0, total: 0 });
  const byDoctor = new Map<string, Row>();
  const byDept = new Map<string, Row>();
  const byService = new Map<string, { name: string; count: number; amount: number }>();
  const referrals = new Map<string, number>();
  type RefRow = { name: string; patients: number; lab: number; xray: number; amount: number; share: number };
  const testRefs = new Map<string, RefRow>();
  const claims: { date: string; token: string; patient: string; mr: number; cnic?: string; region?: string; scheme?: string; doctor: string; amount: number }[] = [];

  for (const t of tokens) {
    if (t.status === 'cancelled') {
      summary.cancelled += 1;
      continue;
    }
    const totals = tokenTotals(t);
    summary.tokens += 1;
    summary.billed += totals.billed;
    summary.discount += totals.discount;
    summary.refunded += totals.refunded;
    summary.patientNet += totals.patientNet;
    summary.schemeDue += totals.schemeDue;
    summary.onCredit += totals.onCredit;
    byType[t.type] = (byType[t.type] ?? 0) + 1;

    const dKey = t.doctorId ? String(t.doctorId) : 'tests';
    const doc = byDoctor.get(dKey) ?? blank(t.doctorId ? (docName.get(dKey) ?? 'Doctor') : 'Test only');
    const depKey = t.departmentId ? String(t.departmentId) : 'none';
    const dep = byDept.get(depKey) ?? blank(t.departmentId ? (deptName.get(depKey) ?? 'Department') : 'No department');
    doc.tokens += 1;
    dep.tokens += 1;
    for (const line of t.charges) {
      const amount = lineNet(line) - lineRefunded(line);
      const field = line.kind === 'consultation' ? 'consultation' : line.kind === 'pharmacy' ? 'pharmacy' : 'tests';
      doc[field] += amount;
      doc.total += amount;
      dep[field] += amount;
      dep.total += amount;
      if (line.kind === 'service') {
        const s = byService.get(line.label) ?? { name: line.label, count: 0, amount: 0 };
        s.count += 1;
        s.amount += amount;
        byService.set(line.label, s);
      }
    }
    byDoctor.set(dKey, doc);
    byDept.set(depKey, dep);
    if (t.referredBy) referrals.set(t.referredBy, (referrals.get(t.referredBy) ?? 0) + 1);
    // Referred tests: "Ordered by" on test / X-Ray tokens, else the consulting doctor who added them.
    const refId = t.orderedByDoctorId ?? t.doctorId;
    const diagLines = t.charges.filter((c) => c.kind === 'service' && c.serviceId && ['lab', 'radiology'].includes(svcCat.get(String(c.serviceId)) ?? ''));
    if (diagLines.length) {
      const k = refId ? String(refId) : 'none';
      const r = testRefs.get(k) ?? { name: refId ? (docName.get(k) ?? 'Doctor') : 'No doctor (walk-in)', patients: 0, lab: 0, xray: 0, amount: 0, share: 0 };
      r.patients += 1;
      for (const c of diagLines) {
        if (svcCat.get(String(c.serviceId)) === 'radiology') r.xray += 1;
        else r.lab += 1;
        r.amount += lineNet(c) - lineRefunded(c);
      }
      testRefs.set(k, r);
    }
    if (t.payer?.type === 'govt_card') {
      summary.govtTokens += 1;
      claims.push({
        date: t.date,
        token: padToken(t.tokenNumber),
        patient: t.patientSnapshot?.name ?? '',
        mr: t.patientSnapshot?.mrNumber ?? 0,
        cnic: t.payer.cnic,
        region: t.payer.region,
        scheme: t.payer.scheme,
        doctor: t.doctorId ? (docName.get(String(t.doctorId)) ?? '') : 'Test only',
        amount: totals.schemeDue,
      });
    }
  }

  // Money actually received / given back, from the ledger (handover 11.6).
  const start = pkDayRange(from).start;
  const end = pkDayRange(to).end;
  const ledger = await CashTransaction.aggregate<{ _id: { direction: string; method: string }; amount: number }>([
    { $match: { businessId: ctx.businessId, branchId: ctx.branchId, 'source.model': 'Token', at: { $gte: start, $lte: end } } },
    { $group: { _id: { direction: '$direction', method: '$method' }, amount: { $sum: '$amount' } } },
  ]);
  const methods = ['cash', 'easypaisa', 'jazzcash', 'credit'].map((m) => ({
    method: m,
    in: ledger.filter((l) => l._id.method === m && l._id.direction === 'in').reduce((s, l) => s + l.amount, 0),
    out: ledger.filter((l) => l._id.method === m && l._id.direction === 'out').reduce((s, l) => s + l.amount, 0),
  }));

  // Referral share booked on these tokens (Doctor Payouts → category "Referred tests").
  const shares = await DoctorEarning.aggregate<{ _id: unknown; total: number }>([
    { $match: { businessId: ctx.businessId, category: 'referral', sourceType: 'token', sourceId: { $in: tokens.map((t) => t._id) } } },
    { $group: { _id: '$doctorId', total: { $sum: '$amount' } } },
  ]);
  for (const sh of shares) {
    const r = testRefs.get(String(sh._id));
    if (r) r.share += sh.total;
  }

  const sortTotal = <T extends { total?: number; amount?: number }>(a: T, b: T) => (b.total ?? b.amount ?? 0) - (a.total ?? a.amount ?? 0);
  return {
    from,
    to,
    summary,
    byType,
    methods,
    byDoctor: [...byDoctor.values()].sort(sortTotal),
    byDepartment: [...byDept.values()].sort(sortTotal),
    byService: [...byService.values()].sort(sortTotal),
    testReferrals: [...testRefs.values()].sort((a, b) => b.amount - a.amount),
    referrals: [...referrals.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    claims,
  };
});
