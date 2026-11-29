/**
 * LocalPro → Carefellow migration, one business at a time (handover section 15).
 *
 *   npx tsx --env-file=.env.local scripts/migrate-localpro.ts --business city-care-hospital-demo --dry-run
 *   npx tsx --env-file=.env.local scripts/migrate-localpro.ts --business asad-clinic
 *
 * Needs LOCALPRO_MONGODB_URI (source, read-only user) and MONGODB_URI (target).
 * Keeps every Mongo `_id`, so references survive. Users keep their bcrypt
 * hashes, so logins keep working. Re-running is safe: documents are upserted
 * by `_id`.
 *
 * Mappers marked "VERIFY" were written from the handover's data model
 * (section 7), without the LocalPro source. Check them against a real
 * LocalPro export before the first live run; `--dry-run` prints a sample of
 * each mapped document for that purpose.
 */
import mongoose, { type Connection } from 'mongoose';

type Doc = Record<string, unknown> & { _id: mongoose.Types.ObjectId };
type Mapper = (d: Doc, ctx: MapCtx) => Doc | Doc[] | null;
interface MapCtx {
  businessId: mongoose.Types.ObjectId;
  mainBranchId: mongoose.Types.ObjectId | null;
}
interface Step {
  /** LocalPro collection name. */
  from: string;
  /** Carefellow collection name. */
  to: string;
  map: Mapper;
}

/* ── args ─────────────────────────────────────────────────── */

const args = process.argv.slice(2);
const slug = args[args.indexOf('--business') + 1];
const dryRun = args.includes('--dry-run');
if (!slug || slug.startsWith('--')) {
  console.error('Usage: migrate-localpro.ts --business <slug> [--dry-run]');
  process.exit(1);
}

/* ── helpers ──────────────────────────────────────────────── */

const n = (v: unknown) => Math.round(Number(v) || 0);
const id = (v: unknown) => (v ? new mongoose.Types.ObjectId(String(v)) : undefined);
const same: Mapper = (d) => d;
const dateKey = (v: unknown) => (v ? new Date(v as string).toISOString().slice(0, 10) : undefined);
const refundsOf = (r: unknown, reason = 'Migrated refund') =>
  r && n((r as { amount?: unknown }).amount) > 0
    ? [{ amount: n((r as { amount?: unknown }).amount), method: (r as { method?: string }).method ?? 'cash', reason: (r as { reason?: string }).reason ?? reason, at: (r as { at?: Date }).at ?? new Date() }]
    : [];

/**
 * LocalPro token (flat fee/test/pharmacy fields) → Carefellow charge lines (F3).
 * VERIFY: field names of tests[] and refunds.
 */
const mapToken: Mapper = (d) => {
  const charges: Doc[] = [];
  const payerShare = (d.payer as { type?: string } | undefined)?.type === 'govt_card' ? 'scheme' : 'patient';
  if (d.doctorId && n(d.consultationFee) > 0) {
    charges.push({
      _id: new mongoose.Types.ObjectId(),
      kind: 'consultation',
      label: 'Consultation',
      doctorId: id(d.doctorId),
      feeType: d.feeType ?? 'full',
      price: n(d.consultationFee),
      discount: n(d.discount),
      payerShare,
      refunds: refundsOf(d.consultationRefund ?? d.refund),
    });
  }
  for (const t of (d.tests as Doc[] | undefined) ?? []) {
    charges.push({
      _id: t._id ?? new mongoose.Types.ObjectId(),
      kind: 'service',
      serviceId: id(t.serviceId ?? t.testId),
      label: String(t.name ?? t.testName ?? 'Test'),
      price: n(t.price),
      discount: n(t.discount),
      payerShare,
      status: t.status === 'ready' || t.status === 'completed' ? 'ready' : 'pending',
      refunds: refundsOf(t.refund),
    });
  }
  if (n(d.pharmacyAmount) > 0) {
    charges.push({
      _id: new mongoose.Types.ObjectId(),
      kind: 'pharmacy',
      label: 'Pharmacy',
      price: n(d.pharmacyAmount),
      discount: n(d.pharmacyDiscount),
      payerShare,
      refunds: refundsOf(d.pharmacyRefund),
    });
  }
  const pay = d.payment as { amount?: unknown; method?: string } | undefined;
  return {
    ...d,
    date: d.date ? String(d.date).slice(0, 10) : dateKey(d.createdAt),
    charges,
    payments: pay && n(pay.amount) > 0 ? [{ _id: new mongoose.Types.ObjectId(), amount: n(pay.amount), method: pay.method ?? 'cash', at: d.createdAt }] : [],
  };
};

/**
 * LocalPro admission (doctorVisits[], tests[], pharmacyAmount, advance, payments[]) →
 * Carefellow charges[] + payments[] (kinds advance / deposit / final / returned).
 * Room charges are recomputed from stays[], so they are not copied. VERIFY.
 */
const mapAdmission: Mapper = (d) => {
  const charges: Doc[] = [];
  for (const v of (d.doctorVisits as Doc[] | undefined) ?? []) {
    charges.push({ _id: v._id ?? new mongoose.Types.ObjectId(), kind: 'doctor_visit', label: `Visit${v.doctorName ? `: ${v.doctorName}` : ''}`, doctorId: id(v.doctorId), date: dateKey(v.date), price: n(v.fee ?? v.amount), discount: 0, refunds: refundsOf(v.refund) });
  }
  for (const t of (d.tests as Doc[] | undefined) ?? []) {
    charges.push({ _id: t._id ?? new mongoose.Types.ObjectId(), kind: 'service', serviceId: id(t.serviceId ?? t.testId), label: String(t.name ?? 'Test'), price: n(t.price), discount: n(t.discount), status: 'ready', refunds: refundsOf(t.refund) });
  }
  if (n(d.pharmacyAmount) > 0) charges.push({ _id: new mongoose.Types.ObjectId(), kind: 'pharmacy', label: 'Medicines', price: n(d.pharmacyAmount), discount: n(d.pharmacyDiscount), refunds: [] });
  const payments: Doc[] = [];
  if (n(d.advance) > 0) payments.push({ _id: new mongoose.Types.ObjectId(), kind: 'advance', amount: n(d.advance), method: d.advanceMethod ?? 'cash', at: d.admissionDate ?? d.createdAt });
  for (const p of (d.payments as Doc[] | undefined) ?? []) payments.push({ _id: p._id ?? new mongoose.Types.ObjectId(), kind: n(p.amount) < 0 ? 'returned' : 'deposit', amount: Math.abs(n(p.amount)), method: p.method ?? 'cash', at: p.at ?? p.date });
  if (d.finalPayment && n((d.finalPayment as Doc).amount) > 0) payments.push({ _id: new mongoose.Types.ObjectId(), kind: 'final', amount: n((d.finalPayment as Doc).amount), method: (d.finalPayment as Doc).method ?? 'cash', at: d.dischargeDate });
  if (n(d.creditAmount) > 0) payments.push({ _id: new mongoose.Types.ObjectId(), kind: 'final', amount: n(d.creditAmount), method: 'credit', at: d.dischargeDate });
  return {
    ...d,
    charges,
    payments,
    discount: n(d.discount),
    discharge: d.dischargeDate
      ? { at: d.dischargeDate, type: d.dischargeType, condition: d.dischargeCondition, referredTo: d.referredTo, creditAmount: n(d.creditAmount) || undefined, gatePassNumber: d.gatePassNumber, summary: d.dischargeSummary }
      : undefined,
  };
};

/** OTBooking → Procedure (F4). VERIFY. */
const mapOt: Mapper = (d) => ({
  ...d,
  admissionId: id(d.admissionId ?? d.admission),
  surgeonId: id(d.surgeonId ?? d.surgeon),
  otRoomId: id(d.otRoomId ?? d.room),
  name: d.procedure ?? d.name,
  charge: n(d.charge),
  status: d.status === 'done' ? 'completed' : d.status,
});

/** TestCatalog → Service (lab parameters kept). VERIFY. */
const mapTestCatalog: Mapper = (d) => ({ ...d, category: d.category ?? 'lab', price: n(d.price), isActive: d.isActive ?? true });

/** Subscription ledger → SubscriptionEntry (+ the invoice snapshot, if any → SubscriptionInvoice). */
const mapSubscription: Mapper = (d, ctx) => {
  const out: Doc[] = [{ _id: d._id, businessId: ctx.businessId, kind: d.type === 'payment' || d.kind === 'payment' ? 'payment' : 'charge', amount: Math.abs(n(d.amount)), invoiceNumber: d.invoiceNumber, method: d.method, note: d.note, createdAt: d.createdAt, __to: 'subscriptionentries' }];
  return out;
};

/**
 * Order matters: parents before children. `to` is the Carefellow collection
 * name (Mongoose pluralised lower-case).
 */
const STEPS: Step[] = [
  { from: 'branches', to: 'branches', map: same },
  { from: 'users', to: 'users', map: same }, // same password hashes
  { from: 'departments', to: 'departments', map: same },
  { from: 'doctors', to: 'doctors', map: same }, // commission rules: VERIFY shape → { opd: {type, value}, … }
  { from: 'testcatalogs', to: 'services', map: mapTestCatalog },
  { from: 'patients', to: 'patients', map: same },
  { from: 'tokens', to: 'tokens', map: mapToken },
  { from: 'visits', to: 'prescriptions', map: (d) => ((d.prescription as unknown[] | undefined)?.length ? { ...d, medicines: d.prescription } : null) },
  { from: 'testresults', to: 'diagnosticorders', map: same }, // VERIFY: values[] shape
  { from: 'wards', to: 'wards', map: same },
  { from: 'beds', to: 'beds', map: same },
  { from: 'otrooms', to: 'otrooms', map: same },
  { from: 'admissions', to: 'admissions', map: mapAdmission },
  { from: 'otbookings', to: 'procedures', map: mapOt },
  { from: 'suppliers', to: 'suppliers', map: same },
  { from: 'products', to: 'products', map: same }, // batches[] kept with their _ids (FIFO + returns)
  { from: 'purchases', to: 'purchases', map: same },
  { from: 'sales', to: 'sales', map: same },
  { from: 'cashtransactions', to: 'cashtransactions', map: same },
  { from: 'cashshifts', to: 'cashshifts', map: same },
  { from: 'doctorearnings', to: 'doctorearnings', map: same },
  { from: 'doctorpayouts', to: 'doctorpayouts', map: same },
  { from: 'staffs', to: 'staffs', map: same },
  { from: 'attendances', to: 'attendances', map: same },
  { from: 'dutyrosters', to: 'dutyrosters', map: same },
  { from: 'leaverequests', to: 'leaverequests', map: same },
  { from: 'staffadvances', to: 'staffadvances', map: same },
  { from: 'payrolls', to: 'payrolls', map: same },
  { from: 'expenses', to: 'expenses', map: same },
  { from: 'auditlogs', to: 'auditlogs', map: same },
  { from: 'subscriptions', to: 'subscriptionentries', map: mapSubscription },
];

/** LocalPro counter key → Carefellow counter key (handover 15.3). VERIFY source keys. */
const COUNTER_KEYS: Record<string, string> = {
  mrNumber: 'mr',
  treatmentNumber: 'treatment',
  admissionNumber: 'admission',
  erNumber: 'er',
  invoiceNumber: 'sale',
  doctorPayout: 'doctor_payout',
  gatePass: 'gate_pass',
};

/* ── run ──────────────────────────────────────────────────── */

async function copy(src: Connection, dst: Connection, step: Step, ctx: MapCtx) {
  const cursor = src.collection(step.from).find({ businessId: ctx.businessId });
  let read = 0;
  let written = 0;
  let sample: unknown = null;
  const batch: { target: string; doc: Doc }[] = [];
  const flush = async () => {
    if (dryRun || batch.length === 0) return void (batch.length = 0);
    const byTarget = new Map<string, Doc[]>();
    for (const b of batch) byTarget.set(b.target, [...(byTarget.get(b.target) ?? []), b.doc]);
    for (const [target, docs] of byTarget) {
      await dst.collection(target).bulkWrite(docs.map((doc) => ({ replaceOne: { filter: { _id: doc._id }, replacement: doc, upsert: true } })) as never);
    }
    batch.length = 0;
  };
  for await (const raw of cursor) {
    read += 1;
    const mapped = step.map(raw as Doc, ctx);
    for (const m of mapped === null ? [] : Array.isArray(mapped) ? mapped : [mapped]) {
      const target = (m.__to as string | undefined) ?? step.to;
      delete m.__to;
      if (!m.businessId) m.businessId = ctx.businessId;
      if (!sample) sample = m;
      batch.push({ target, doc: m });
      written += 1;
    }
    if (batch.length >= 500) await flush();
  }
  await flush();
  console.log(`${step.from.padEnd(18)} → ${step.to.padEnd(20)} read ${String(read).padStart(6)}  ${dryRun ? 'would write' : 'wrote'} ${written}`);
  if (dryRun && sample) console.log('   sample:', JSON.stringify(sample).slice(0, 400));
  return { read, written };
}

/** Section 15.6: numbers that must match exactly after the move. */
async function verify(src: Connection, dst: Connection, ctx: MapCtx) {
  const sum = async (c: Connection, coll: string, field: string, match: Record<string, unknown> = {}) => {
    const r = await c.collection(coll).aggregate([{ $match: { businessId: ctx.businessId, ...match } }, { $group: { _id: null, t: { $sum: `$${field}` } } }]).toArray();
    return Math.round(r[0]?.t ?? 0);
  };
  const checks: [string, number, number][] = [
    ['patients', await src.collection('patients').countDocuments({ businessId: ctx.businessId }), await dst.collection('patients').countDocuments({ businessId: ctx.businessId })],
    ['open admissions', await src.collection('admissions').countDocuments({ businessId: ctx.businessId, status: 'admitted' }), await dst.collection('admissions').countDocuments({ businessId: ctx.businessId, status: 'admitted' })],
    ['patient credit', await sum(src, 'patients', 'credit.currentBalance'), await sum(dst, 'patients', 'credit.currentBalance')],
    ['supplier balances', await sum(src, 'suppliers', 'balance'), await sum(dst, 'suppliers', 'balance')],
    ['cash ledger in', await sum(src, 'cashtransactions', 'amount', { direction: 'in' }), await sum(dst, 'cashtransactions', 'amount', { direction: 'in' })],
  ];
  let ok = true;
  for (const [label, a, b] of checks) {
    const same = a === b;
    ok &&= same;
    console.log(`${same ? '✓' : '✗'} ${label.padEnd(20)} LocalPro ${a}  Carefellow ${b}`);
  }
  return ok;
}

async function main() {
  const srcUri = process.env.LOCALPRO_MONGODB_URI;
  const dstUri = process.env.MONGODB_URI;
  if (!srcUri || !dstUri) throw new Error('Set LOCALPRO_MONGODB_URI and MONGODB_URI.');
  const src = await mongoose.createConnection(srcUri).asPromise();
  const dst = await mongoose.createConnection(dstUri).asPromise();
  try {
    const business = await src.collection('businesses').findOne({ slug });
    if (!business) throw new Error(`No LocalPro business with slug "${slug}".`);
    if (!['hospital', 'clinic', 'medical_store'].includes(business.type)) throw new Error(`"${slug}" is a ${business.type} tenant; only medical tenants move to Carefellow.`);
    const mainBranch = await src.collection('branches').findOne({ businessId: business._id, isMain: true });
    const ctx: MapCtx = { businessId: business._id as mongoose.Types.ObjectId, mainBranchId: (mainBranch?._id as mongoose.Types.ObjectId) ?? null };
    console.log(`${dryRun ? 'DRY RUN · ' : ''}${business.name} (${business.type}) ${business._id}`);

    // Business itself: settings and subscription carried unchanged (15.8). pendingInvoice LP-INV stays as is.
    if (!dryRun) await dst.collection('businesses').replaceOne({ _id: business._id }, business, { upsert: true });

    for (const step of STEPS) await copy(src, dst, step, ctx);

    // Counters (15.3): continue every number from where LocalPro stopped.
    const counters = await src.collection('counters').find({ businessId: business._id }).toArray();
    for (const c of counters) {
      const key = COUNTER_KEYS[c.key as string] ?? (c.key as string);
      console.log(`counter ${String(c.key).padEnd(18)} → ${key.padEnd(16)} ${c.value ?? c.seq}`);
      if (!dryRun) await dst.collection('counters').updateOne({ businessId: business._id, key }, { $max: { value: c.value ?? c.seq ?? 0 } }, { upsert: true });
    }

    if (!dryRun) {
      const ok = await verify(src, dst, ctx);
      console.log(ok ? '\nAll checks match. Next: make LocalPro read-only for this business and switch users.' : '\nSome checks do NOT match. Do not cut over.');
      process.exitCode = ok ? 0 : 2;
    }
  } finally {
    await src.close();
    await dst.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
