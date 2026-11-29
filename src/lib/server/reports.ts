import 'server-only';
import mongoose from 'mongoose';
import { ApiError, type ApiContext } from './api';
import { rs } from '@/lib/money';
import { pkDate, pkDayRange } from '@/lib/tz';
import { Admission } from '@/models/Admission';
import { Branch } from '@/models/Branch';
import { CashShift } from '@/models/CashShift';
import { Bed, Ward } from '@/models/Ward';
import { alos, occupancyPct, occupiedBedDays } from '@/lib/census';
import { CashTransaction } from '@/models/CashTransaction';
import { DoctorEarning, DoctorPayout } from '@/models/DoctorEarning';
import { Patient } from '@/models/Patient';
import { Product } from '@/models/Product';
import { Sale } from '@/models/Sale';
import { Attendance, Payroll, Staff, StaffAdvance } from '@/models/Staff';
import { Supplier } from '@/models/Supplier';
import { Token } from '@/models/Token';

/**
 * Reports beyond the Daily Summary (handover 6.15): revenue & net profit,
 * patients, inventory, credit list, commission, staff.
 */
export interface Range {
  from: string;
  to: string;
  start: Date;
  end: Date;
}

const isDate = (v: string | null): v is string => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v));
export function rangeOf(u: URLSearchParams): Range {
  const from = isDate(u.get('from')) ? u.get('from')! : `${pkDate().slice(0, 8)}01`;
  const to = isDate(u.get('to')) ? u.get('to')! : pkDate();
  if (to < from) throw new ApiError(400, '"To" is before "from".');
  return { from, to, start: pkDayRange(from).start, end: pkDayRange(to).end };
}
const oid = (v: unknown) => new mongoose.Types.ObjectId(String(v));

/* ── Revenue & net profit (cash basis) ───────────────────── */

const INCOME_LABEL: Record<string, string> = { opd: 'OPD', lab: 'Lab', ipd: 'IPD', er: 'Emergency', pharmacy: 'Pharmacy', walkin: 'Walk-in', credit: 'Khata collected', other: 'Other' };

export async function profitReport(ctx: ApiContext, r: Range) {
  const base = { businessId: oid(ctx.businessId), branchId: oid(ctx.branchId) };
  const [ledger, sales] = await Promise.all([
    CashTransaction.aggregate<{ _id: { c: string; d: string; k: string }; amount: number }>([
      { $match: { ...base, at: { $gte: r.start, $lte: r.end }, method: { $ne: 'credit' } } },
      { $group: { _id: { c: '$category', d: '$direction', k: '$kind' }, amount: { $sum: '$amount' } } },
    ]),
    // Cost of medicines sold (counter + ward), less returns.
    Sale.aggregate<{ _id: string; cost: number; total: number }>([
      { $match: { ...base, createdAt: { $gte: r.start, $lte: r.end } } },
      { $unwind: '$items' },
      { $group: { _id: '$type', cost: { $sum: '$items.cost' }, total: { $sum: '$items.lineTotal' } } },
    ]),
  ]);
  const income = new Map<string, { in: number; out: number }>();
  let expenses = 0;
  let salaries = 0;
  let advances = 0;
  let payouts = 0;
  let supplierPaid = 0;
  for (const x of ledger) {
    const { c, d, k } = x._id;
    if (c === 'expense') {
      const sign = d === 'out' ? 1 : -1; // an "in" here is a reversed expense
      if (k === 'salary') salaries += sign * x.amount;
      else if (k === 'staff_advance') advances += sign * x.amount;
      else expenses += sign * x.amount;
    } else if (k === 'supplier_payment' || k === 'purchase_payment') {
      // Stock bought: counted as cost only when sold (medicines at cost), so kept out of profit.
      supplierPaid += d === 'out' ? x.amount : -x.amount;
    } else if (c === 'payout') payouts += d === 'out' ? x.amount : -x.amount;
    else {
      const v = income.get(c) ?? { in: 0, out: 0 };
      v[d === 'in' ? 'in' : 'out'] += x.amount;
      income.set(c, v);
    }
  }
  const byDepartment = [...income.entries()]
    .map(([c, v]) => ({ key: INCOME_LABEL[c] ?? c, received: v.in, refunded: v.out, net: v.in - v.out }))
    .sort((a, b) => b.net - a.net);
  const revenue = byDepartment.reduce((s, x) => s + x.net, 0);
  const sold = sales.find((s) => s._id === 'sale');
  const returned = sales.find((s) => s._id === 'return');
  const medicineCost = rs((sold?.cost ?? 0) - (returned?.cost ?? 0));
  const canCost = ctx.session.sessionUser.permissions.canViewCostPrice;
  const costs = [
    ...(canCost ? [{ key: 'Medicines sold (at cost)', amount: medicineCost }] : []),
    { key: 'Expenses', amount: rs(expenses) },
    { key: 'Salaries', amount: rs(salaries) },
    { key: 'Doctor payouts', amount: rs(payouts) },
  ];
  return {
    from: r.from,
    to: r.to,
    byDepartment,
    revenue,
    costs,
    netProfit: revenue - costs.reduce((s, c) => s + c.amount, 0),
    advancesGiven: rs(advances),
    supplierPaid: rs(supplierPaid),
    costHidden: !canCost,
    pharmacySales: rs((sold?.total ?? 0) - (returned?.total ?? 0)),
  };
}

/* ── Patients ────────────────────────────────────────────── */

export async function patientsReport(ctx: ApiContext, r: Range) {
  const base = { businessId: oid(ctx.businessId), branchId: oid(ctx.branchId) };
  const [newPatients, tokens, byDoctor, admissions, discharged] = await Promise.all([
    Patient.countDocuments({ businessId: ctx.businessId, createdAt: { $gte: r.start, $lte: r.end } }),
    Token.aggregate<{ _id: null; visits: number; patients: string[] }>([
      { $match: { ...base, date: { $gte: r.from, $lte: r.to }, status: { $ne: 'cancelled' } } },
      { $group: { _id: null, visits: { $sum: 1 }, patients: { $addToSet: '$patientId' } } },
    ]),
    Token.aggregate<{ _id: mongoose.Types.ObjectId | null; n: number; name?: string }>([
      { $match: { ...base, date: { $gte: r.from, $lte: r.to }, status: { $ne: 'cancelled' } } },
      { $group: { _id: '$doctorId', n: { $sum: 1 } } },
      { $lookup: { from: 'doctors', localField: '_id', foreignField: '_id', as: 'd' } },
      { $project: { n: 1, name: { $first: '$d.name' } } },
      { $sort: { n: -1 } },
    ]),
    Admission.aggregate<{ _id: string; n: number }>([
      { $match: { ...base, admittedAt: { $gte: r.start, $lte: r.end } } },
      { $group: { _id: '$kind', n: { $sum: 1 } } },
    ]),
    Admission.countDocuments({ ...base, status: 'discharged', 'discharge.at': { $gte: r.start, $lte: r.end } }),
  ]);
  const t = tokens[0];
  return {
    from: r.from,
    to: r.to,
    newPatients,
    opdVisits: t?.visits ?? 0,
    uniquePatients: t?.patients.length ?? 0,
    admissions: admissions.find((a) => a._id === 'ipd')?.n ?? 0,
    erVisits: admissions.find((a) => a._id === 'er')?.n ?? 0,
    discharged,
    byDoctor: byDoctor.map((d) => ({ key: d.name ?? 'Test only', n: d.n })),
  };
}

/* ── Inventory ───────────────────────────────────────────── */

export async function inventoryReport(ctx: ApiContext) {
  const today = pkDate();
  const alertDays = ctx.business.settings?.expiryAlertDays ?? 60;
  const soon = pkDate(new Date(Date.now() + alertDays * 86400000));
  const canCost = ctx.session.sessionUser.permissions.canViewCostPrice;
  const products = await Product.find({ businessId: ctx.businessId, isActive: { $ne: false } })
    .select('name unit salePrice purchasePrice lowStockThreshold batches')
    .lean();
  let costValue = 0;
  let saleValue = 0;
  let expiredValue = 0;
  const low: { name: string; stock: number; threshold: number }[] = [];
  const expiring: { name: string; batch: string; expiry: string; quantity: number; expired: boolean }[] = [];
  for (const p of products) {
    const mine = p.batches.filter((b) => String(b.branchId) === String(ctx.branchId) && b.quantity > 0);
    let stock = 0;
    for (const b of mine) {
      const cost = b.quantity * (b.purchasePrice || p.purchasePrice || 0);
      if (b.expiry < today) {
        expiredValue += cost;
        expiring.push({ name: p.name, batch: b.batchNumber, expiry: b.expiry, quantity: b.quantity, expired: true });
        continue;
      }
      stock += b.quantity;
      costValue += cost;
      saleValue += b.quantity * p.salePrice;
      if (b.expiry <= soon) expiring.push({ name: p.name, batch: b.batchNumber, expiry: b.expiry, quantity: b.quantity, expired: false });
    }
    if (stock <= (p.lowStockThreshold ?? 10)) low.push({ name: p.name, stock, threshold: p.lowStockThreshold ?? 10 });
  }
  return {
    products: products.length,
    costValue: canCost ? rs(costValue) : null,
    saleValue: rs(saleValue),
    expiredValue: canCost ? rs(expiredValue) : null,
    low: low.sort((a, b) => a.stock - b.stock),
    expiring: expiring.sort((a, b) => (a.expiry < b.expiry ? -1 : 1)),
    alertDays,
  };
}

/* ── Credit list (khata) ─────────────────────────────────── */

export async function creditReport(ctx: ApiContext) {
  const [patients, suppliers] = await Promise.all([
    Patient.find({ businessId: ctx.businessId, 'credit.currentBalance': { $gt: 0 } })
      .select('name mrNumber phone credit updatedAt')
      .sort({ 'credit.currentBalance': -1 })
      .limit(1000)
      .lean(),
    Supplier.find({ businessId: ctx.businessId, balance: { $gt: 0 } }).select('name phone balance').sort({ balance: -1 }).lean(),
  ]);
  return {
    patients: patients.map((p) => ({ _id: String(p._id), name: p.name, mrNumber: p.mrNumber, phone: p.phone, balance: p.credit.currentBalance })),
    patientTotal: patients.reduce((s, p) => s + p.credit.currentBalance, 0),
    suppliers: suppliers.map((s) => ({ _id: String(s._id), name: s.name, phone: s.phone, balance: s.balance })),
    supplierTotal: suppliers.reduce((s, x) => s + x.balance, 0),
  };
}

/* ── Commission ──────────────────────────────────────────── */

export async function commissionReport(ctx: ApiContext, r: Range) {
  const [earned, paid] = await Promise.all([
    DoctorEarning.aggregate<{ _id: { d: mongoose.Types.ObjectId; c: string }; name: string; amount: number; lines: number }>([
      { $match: { businessId: oid(ctx.businessId), date: { $gte: r.from, $lte: r.to } } },
      { $group: { _id: { d: '$doctorId', c: '$category' }, name: { $first: '$doctorName' }, amount: { $sum: '$amount' }, lines: { $sum: 1 } } },
    ]),
    DoctorPayout.aggregate<{ _id: mongoose.Types.ObjectId; amount: number; n: number }>([
      { $match: { businessId: oid(ctx.businessId), createdAt: { $gte: r.start, $lte: r.end } } },
      { $group: { _id: '$doctorId', amount: { $sum: '$amount' }, n: { $sum: 1 } } },
    ]),
  ]);
  const doctors = new Map<string, { name: string; opd: number; ipd_visit: number; diagnostics: number; ot: number; total: number; paid: number }>();
  for (const e of earned) {
    const k = String(e._id.d);
    const row = doctors.get(k) ?? { name: e.name, opd: 0, ipd_visit: 0, diagnostics: 0, ot: 0, total: 0, paid: 0 };
    row[e._id.c as 'opd'] += e.amount;
    row.total += e.amount;
    doctors.set(k, row);
  }
  for (const p of paid) {
    const row = doctors.get(String(p._id));
    if (row) row.paid += p.amount;
  }
  return { from: r.from, to: r.to, doctors: [...doctors.values()].sort((a, b) => b.total - a.total) };
}

/* ── Staff ───────────────────────────────────────────────── */

export async function staffReport(ctx: ApiContext, r: Range) {
  const month = r.to.slice(0, 7);
  const [staff, att, payroll, advances] = await Promise.all([
    Staff.find({ businessId: ctx.businessId, isActive: true }).select('name designation salary').sort({ name: 1 }).lean(),
    Attendance.aggregate<{ _id: { s: mongoose.Types.ObjectId; st: string }; n: number }>([
      { $match: { businessId: oid(ctx.businessId), date: { $gte: r.from, $lte: r.to } } },
      { $group: { _id: { s: '$staffId', st: '$status' }, n: { $sum: 1 } } },
    ]),
    Payroll.find({ businessId: ctx.businessId, month }).lean(),
    StaffAdvance.find({ businessId: ctx.businessId }).lean(),
  ]);
  const count = (id: unknown, st: string) => att.find((a) => String(a._id.s) === String(id) && a._id.st === st)?.n ?? 0;
  return {
    from: r.from,
    to: r.to,
    month,
    rows: staff.map((s) => {
      const p = payroll.find((x) => String(x.staffId) === String(s._id));
      return {
        name: s.name,
        designation: s.designation,
        salary: s.salary,
        present: count(s._id, 'present') + count(s._id, 'late'),
        late: count(s._id, 'late'),
        absent: count(s._id, 'absent'),
        leave: count(s._id, 'leave'),
        net: p?.net ?? null,
        paid: p?.status === 'paid',
        advanceOwed: advances.filter((a) => String(a.staffId) === String(s._id)).reduce((t, a) => t + a.amount - (a.recovered ?? 0), 0),
      };
    }),
    salaryBill: staff.reduce((t, s) => t + s.salary, 0),
  };
}

/* ── IPD census (phase 10) ───────────────────────────────── */

export async function censusReport(ctx: ApiContext, r: Range) {
  const base = { businessId: oid(ctx.businessId), branchId: oid(ctx.branchId) };
  const now = new Date();
  const [wards, beds, adms] = await Promise.all([
    Ward.find({ businessId: ctx.businessId, branchId: ctx.branchId }).select('name isEmergency isActive').lean(),
    Bed.find({ businessId: ctx.businessId, branchId: ctx.branchId, isActive: true }).select('wardId status').lean(),
    // Everything that overlaps the period: admitted before its end and not discharged before its start.
    Admission.find({ ...base, admittedAt: { $lte: r.end }, $or: [{ status: 'admitted' }, { 'discharge.at': { $gte: r.start } }] })
      .select('kind admissionNumber admittedAt status stays discharge.at discharge.bill')
      .lean(),
  ]);
  const stays = adms.flatMap((a) => a.stays.map((s) => ({ wardId: String(s.wardId), from: s.from, to: s.to ?? (a.status === 'discharged' ? a.discharge?.at : null) })));
  const bedDays = occupiedBedDays(stays, r.start, r.end, now);
  const lastWard = (a: (typeof adms)[number]) => String(a.stays.at(-1)?.wardId ?? '');
  const inRange = (d?: Date) => Boolean(d && d >= r.start && d <= r.end);
  const rows = wards
    .filter((w) => w.isActive || bedDays.get(String(w._id)))
    .map((w) => {
      const id = String(w._id);
      const wb = beds.filter((b) => String(b.wardId) === id);
      const admitted = adms.filter((a) => String(a.stays[0]?.wardId ?? '') === id && inRange(a.admittedAt));
      const discharged = adms.filter((a) => lastWard(a) === id && a.status === 'discharged' && inRange(a.discharge?.at));
      const days = rs((bedDays.get(id) ?? 0) * 10) / 10;
      return {
        ward: w.name,
        emergency: Boolean(w.isEmergency),
        beds: wb.length,
        occupiedNow: wb.filter((b) => b.status === 'occupied').length,
        bedDays: days,
        occupancy: occupancyPct(days, wb.length, r.start, r.end, now),
        admissions: admitted.length,
        discharges: discharged.length,
        alos: alos(discharged.map((a) => ({ admittedAt: a.admittedAt, dischargedAt: a.discharge!.at! }))),
        // Final bill of patients discharged from this ward (whole stay, all charges).
        revenue: rs(discharged.reduce((s, a) => s + Number((a.discharge?.bill as { net?: number } | undefined)?.net ?? 0), 0)),
      };
    })
    .sort((a, b) => Number(a.emergency) - Number(b.emergency) || a.ward.localeCompare(b.ward));
  const discharged = adms.filter((a) => a.status === 'discharged' && inRange(a.discharge?.at));
  const totalBeds = rows.reduce((s, x) => s + x.beds, 0);
  const totalDays = rows.reduce((s, x) => s + x.bedDays, 0);
  return {
    from: r.from,
    to: r.to,
    rows,
    totals: {
      beds: totalBeds,
      occupiedNow: rows.reduce((s, x) => s + x.occupiedNow, 0),
      bedDays: Math.round(totalDays * 10) / 10,
      occupancy: occupancyPct(totalDays, totalBeds, r.start, r.end, now),
      admissions: rows.reduce((s, x) => s + x.admissions, 0),
      discharges: discharged.length,
      alos: alos(discharged.map((a) => ({ admittedAt: a.admittedAt, dischargedAt: a.discharge!.at! }))),
      revenue: rows.reduce((s, x) => s + x.revenue, 0),
    },
  };
}

/* ── All branches (owner / manager, phase 10) ────────────── */

export async function branchesReport(ctx: ApiContext, r: Range) {
  if (!['owner', 'manager', 'super_admin'].includes(ctx.user.role)) throw new ApiError(403, 'Only the owner or a manager can see all branches.');
  const businessId = oid(ctx.businessId);
  const [branches, ledger, tokens, admitted, beds, sales, shifts] = await Promise.all([
    Branch.find({ businessId: ctx.businessId }).select('name isMain isActive').sort({ isMain: -1, name: 1 }).lean(),
    CashTransaction.aggregate<{ _id: { b: mongoose.Types.ObjectId; d: string }; amount: number }>([
      { $match: { businessId, at: { $gte: r.start, $lte: r.end }, method: { $ne: 'credit' } } },
      { $group: { _id: { b: '$branchId', d: '$direction' }, amount: { $sum: '$amount' } } },
    ]),
    Token.aggregate<{ _id: mongoose.Types.ObjectId; n: number }>([
      { $match: { businessId, date: { $gte: r.from, $lte: r.to }, status: { $ne: 'cancelled' } } },
      { $group: { _id: '$branchId', n: { $sum: 1 } } },
    ]),
    Admission.aggregate<{ _id: mongoose.Types.ObjectId; n: number }>([{ $match: { businessId, status: 'admitted' } }, { $group: { _id: '$branchId', n: { $sum: 1 } } }]),
    Bed.aggregate<{ _id: mongoose.Types.ObjectId; total: number; occupied: number }>([
      { $match: { businessId, isActive: true } },
      { $group: { _id: '$branchId', total: { $sum: 1 }, occupied: { $sum: { $cond: [{ $eq: ['$status', 'occupied'] }, 1, 0] } } } },
    ]),
    Sale.aggregate<{ _id: { b: mongoose.Types.ObjectId; t: string }; total: number }>([
      { $match: { businessId, createdAt: { $gte: r.start, $lte: r.end }, admissionId: { $exists: false } } },
      { $group: { _id: { b: '$branchId', t: '$type' }, total: { $sum: '$grandTotal' } } },
    ]),
    CashShift.aggregate<{ _id: mongoose.Types.ObjectId; n: number }>([{ $match: { businessId, status: 'open' } }, { $group: { _id: '$branchId', n: { $sum: 1 } } }]),
  ]);
  const same = (a: unknown, b: unknown) => String(a) === String(b);
  const rows = branches.map((b) => {
    const moneyIn = ledger.find((x) => same(x._id.b, b._id) && x._id.d === 'in')?.amount ?? 0;
    const moneyOut = ledger.find((x) => same(x._id.b, b._id) && x._id.d === 'out')?.amount ?? 0;
    const bed = beds.find((x) => same(x._id, b._id));
    return {
      _id: String(b._id),
      name: b.name,
      isMain: b.isMain,
      isActive: b.isActive,
      moneyIn: rs(moneyIn),
      moneyOut: rs(moneyOut),
      net: rs(moneyIn - moneyOut),
      tokens: tokens.find((x) => same(x._id, b._id))?.n ?? 0,
      admittedNow: admitted.find((x) => same(x._id, b._id))?.n ?? 0,
      beds: bed?.total ?? 0,
      bedsOccupied: bed?.occupied ?? 0,
      pharmacySales: rs((sales.find((x) => same(x._id.b, b._id) && x._id.t === 'sale')?.total ?? 0) - (sales.find((x) => same(x._id.b, b._id) && x._id.t === 'return')?.total ?? 0)),
      openShifts: shifts.find((x) => same(x._id, b._id))?.n ?? 0,
    };
  });
  const sum = (k: 'moneyIn' | 'moneyOut' | 'net' | 'tokens' | 'admittedNow' | 'pharmacySales') => rows.reduce((s, x) => s + x[k], 0);
  return {
    from: r.from,
    to: r.to,
    rows,
    totals: { moneyIn: sum('moneyIn'), moneyOut: sum('moneyOut'), net: sum('net'), tokens: sum('tokens'), admittedNow: sum('admittedNow'), pharmacySales: sum('pharmacySales') },
  };
}
