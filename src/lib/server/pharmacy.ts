import 'server-only';
import mongoose, { type ClientSession } from 'mongoose';
import { z } from 'zod';
import { zPhone } from '@/lib/pk';
import { ApiError, type ApiContext } from './api';
import { writeAudit } from './audit';
import { recordCash } from './ledger';
import { nextSequence, SEQ } from './sequence';
import { withTransaction } from './tx';
import { checkRefundLimit } from './limits';
import { Product, MEDICINE_FORMS, type ProductDoc } from '@/models/Product';
import { Supplier, SupplierTx } from '@/models/Supplier';
import { Purchase } from '@/models/Purchase';
import { Sale, StockMove, type SaleDoc } from '@/models/Sale';
import { Patient } from '@/models/Patient';
import { Admission } from '@/models/Admission';
import { rs, PAYMENT_METHODS, type PaymentMethod } from '@/lib/money';
import { pkDate } from '@/lib/tz';
import { addDays, invoiceNo, lineTotal, normalizeExpiry, overdueAmount, pickFifo, returnNo, STOCK_OUT_REASONS, stockOf } from '@/lib/pharmacy';
import { admissionNo, erNo } from '@/lib/ipd';

const oid = z.string().refine((v) => mongoose.isValidObjectId(v), 'invalid id');
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || undefined);
const money = z.coerce.number().min(0).max(100_000_000);
const PURCHASE_SEQ = 'purchase';

function escapeRx(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/* ══ Products ══════════════════════════════════════════════ */

export const productSchema = z.object({
  name: z.string().trim().min(2).max(120),
  urduName: text(120),
  genericName: text(120),
  company: text(80),
  category: text(60),
  form: z.enum(MEDICINE_FORMS).default('Tablet'),
  barcode: text(40),
  unit: z.string().trim().min(1).max(20).default('Tablet'),
  packName: z.string().trim().min(1).max(20).default('Strip'),
  unitsPerPack: z.coerce.number().int().min(1).max(10000).default(1),
  salePrice: money,
  packSalePrice: money.optional(),
  lowStockThreshold: z.coerce.number().int().min(0).max(100000).default(10),
  rackLocation: text(30),
  prescriptionRequired: z.boolean().default(false),
  isActive: z.boolean().default(true),
});

/** One product as the screens see it: branch stock, nearest expiry, cost only if allowed. */
function view(ctx: ApiContext, p: ProductDoc, today = pkDate()) {
  const canCost = ctx.session.sessionUser.permissions.canViewCostPrice;
  const mine = p.batches.filter((b) => b.branchId.equals(ctx.branchId) && b.quantity > 0).sort((a, b) => (a.expiry < b.expiry ? -1 : 1));
  const alertDays = ctx.business.settings?.expiryAlertDays ?? 60;
  const soon = new Date(`${today}T12:00:00+05:00`);
  soon.setUTCDate(soon.getUTCDate() + alertDays);
  const soonStr = soon.toISOString().slice(0, 10);
  const stock = stockOf(p.batches, ctx.branchId, today);
  const expired = mine.filter((b) => b.expiry < today).reduce((s, b) => s + b.quantity, 0);
  return {
    _id: String(p._id),
    name: p.name,
    urduName: p.urduName,
    genericName: p.genericName,
    company: p.company,
    category: p.category,
    form: p.form,
    barcode: p.barcode,
    unit: p.unit,
    packName: p.packName,
    unitsPerPack: p.unitsPerPack,
    salePrice: p.salePrice,
    packSalePrice: p.packSalePrice ?? null,
    purchasePrice: canCost ? p.purchasePrice : null,
    lowStockThreshold: p.lowStockThreshold,
    rackLocation: p.rackLocation,
    prescriptionRequired: p.prescriptionRequired,
    isActive: p.isActive,
    stock,
    expiredStock: expired,
    nextExpiry: mine.find((b) => b.expiry >= today)?.expiry ?? null,
    low: stock <= p.lowStockThreshold,
    expiringSoon: mine.some((b) => b.expiry >= today && b.expiry <= soonStr),
    batches: mine.map((b) => ({
      _id: String(b._id),
      batchNumber: b.batchNumber,
      expiry: b.expiry,
      quantity: b.quantity,
      purchasePrice: canCost ? b.purchasePrice : null,
      expired: b.expiry < today,
    })),
  };
}
export type ProductView = ReturnType<typeof view>;

export async function listProducts(ctx: ApiContext, q: { search?: string | null; filter?: string | null; limit?: number }) {
  const filter: Record<string, unknown> = { businessId: ctx.businessId, isDeleted: false };
  const s = (q.search ?? '').trim();
  if (s) {
    const rx = { $regex: escapeRx(s), $options: 'i' };
    filter.$or = [{ name: rx }, { genericName: rx }, { company: rx }, { barcode: s }];
  }
  const rows = await Product.find(filter).sort({ name: 1 }).limit(Math.min(500, q.limit ?? 300)).lean();
  const today = pkDate();
  let out = rows.map((p) => view(ctx, p, today));
  if (q.filter === 'low') out = out.filter((p) => p.low && p.isActive);
  if (q.filter === 'expiring') out = out.filter((p) => p.expiringSoon);
  if (q.filter === 'expired') out = out.filter((p) => p.expiredStock > 0);
  if (q.filter === 'in_stock') out = out.filter((p) => p.stock > 0);
  return out;
}

export async function findByBarcode(ctx: ApiContext, code: string) {
  const p = await Product.findOne({ businessId: ctx.businessId, isDeleted: false, barcode: code.trim() }).lean();
  return p ? view(ctx, p) : null;
}

export async function saveProduct(ctx: ApiContext, input: z.infer<typeof productSchema>, id?: string) {
  const data = { ...input, salePrice: input.salePrice, barcode: input.barcode || undefined };
  try {
    let doc;
    if (id) {
      if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid product.');
      const before = await Product.findOne({ _id: id, businessId: ctx.businessId, isDeleted: false }).lean();
      if (!before) throw new ApiError(404, 'Medicine not found.');
      doc = await Product.findOneAndUpdate({ _id: id }, { $set: data, ...(input.barcode ? {} : { $unset: { barcode: 1 } }) }, { new: true }).lean();
      await writeAudit(ctx, {
        action: 'product.update',
        entity: 'Product',
        entityId: id,
        entityLabel: input.name,
        oldValue: { salePrice: before.salePrice, unitsPerPack: before.unitsPerPack },
        newValue: { salePrice: input.salePrice, unitsPerPack: input.unitsPerPack },
      });
    } else {
      doc = (await Product.create({ businessId: ctx.businessId, ...data })).toObject();
      await writeAudit(ctx, { action: 'product.create', entity: 'Product', entityId: String(doc._id), entityLabel: input.name });
    }
    return view(ctx, doc as ProductDoc);
  } catch (err) {
    if ((err as { code?: number }).code === 11000) throw new ApiError(409, 'Another medicine already has this barcode.');
    throw err;
  }
}

/** Soft delete with confirmation; needs canStockAdjust (handover 6.5). */
export async function deleteProduct(ctx: ApiContext, id: string, reason: string) {
  ctx.require('canDelete');
  ctx.require('canStockAdjust');
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid product.');
  const p = await Product.findOneAndUpdate({ _id: id, businessId: ctx.businessId, isDeleted: false }, { $set: { isDeleted: true, isActive: false }, $unset: { barcode: 1 } }, { new: true }).lean();
  if (!p) throw new ApiError(404, 'Medicine not found.');
  await writeAudit(ctx, { action: 'product.delete', entity: 'Product', entityId: id, entityLabel: p.name, reason });
  return { ok: true };
}

/* ══ Suppliers ═════════════════════════════════════════════ */

export const supplierSchema = z.object({
  name: z.string().trim().min(2).max(100),
  company: text(100),
  phone: zPhone,
  address: text(200),
  notes: text(300),
  email: z.union([z.literal(''), z.string().trim().email().max(120)]).optional().transform((v) => v || undefined),
  contactPerson: text(80),
  creditDays: z.coerce.number().int().min(0).max(365).default(0),
  /** Only when adding: what we already owe them from before this system. */
  openingBalance: money.optional(),
  isActive: z.boolean().default(true),
});

/** Suppliers with the overdue part of the balance (bills older than their credit days). */
export async function listSuppliers(ctx: ApiContext) {
  const rows = await Supplier.find({ businessId: ctx.businessId }).sort({ isActive: -1, name: 1 }).lean();
  const maxDays = Math.max(0, ...rows.map((r) => r.creditDays ?? 0));
  const today = pkDate();
  const recent = maxDays
    ? await Purchase.find({ businessId: ctx.businessId, date: { $gt: addDays(today, -maxDays) } }).select('supplierId date total').lean()
    : [];
  return rows.map((r) => {
    const days = r.creditDays ?? 0;
    const cutoff = addDays(today, -days);
    const totals = recent.filter((x) => x.supplierId.equals(r._id) && x.date > cutoff).map((x) => x.total);
    return { ...r, overdue: overdueAmount(r.balance, days, totals) };
  });
}

/** Details only — the balance is never edited directly. */
export async function saveSupplier(ctx: ApiContext, input: z.infer<typeof supplierSchema>, id?: string, session?: ClientSession) {
  const { openingBalance, ...details } = input;
  try {
    let doc = id
      ? await Supplier.findOneAndUpdate({ _id: id, businessId: ctx.businessId }, { $set: details }, { new: true, session })
      : (await Supplier.create([{ businessId: ctx.businessId, ...details, balance: 0 }], { session }))[0];
    if (!doc) throw new ApiError(404, 'Supplier not found.');
    if (!id && openingBalance && openingBalance > 0) {
      doc = await supplierEntry(ctx, doc._id, 'opening', rs(openingBalance), undefined, session, { note: 'Opening balance (owed before this system)' });
    }
    await writeAudit(ctx, { action: id ? 'supplier.update' : 'supplier.create', entity: 'Supplier', entityId: String(doc._id), entityLabel: doc.name });
    return doc;
  } catch (err) {
    if ((err as { code?: number }).code === 11000) throw new ApiError(409, 'A supplier with this name already exists.');
    throw err;
  }
}

async function supplierEntry(
  ctx: ApiContext,
  supplierId: mongoose.Types.ObjectId,
  kind: 'purchase' | 'payment' | 'purchase_edit' | 'opening' | 'return' | 'adjustment',
  amount: number,
  ref: { model: string; id: mongoose.Types.ObjectId; label: string } | undefined,
  session: ClientSession | undefined,
  extra: { method?: string; note?: string } = {},
) {
  const s = await Supplier.findOneAndUpdate({ _id: supplierId, businessId: ctx.businessId }, { $inc: { balance: amount } }, { new: true, session });
  if (!s) throw new ApiError(404, 'Supplier not found.');
  await SupplierTx.create(
    [{ businessId: ctx.businessId, branchId: ctx.branchId, supplierId, kind, amount, balanceAfter: s.balance, ref, userId: ctx.user.id, userName: ctx.user.name, ...extra }],
    { session },
  );
  return s;
}

export const supplierPaymentSchema = z.object({
  amount: money.refine((v) => v >= 1, 'must be at least 1'),
  method: z.enum(['cash', 'easypaisa', 'jazzcash', 'bank', 'cheque']),
  note: text(200),
});

export async function paySupplier(ctx: ApiContext, id: string, input: z.infer<typeof supplierPaymentSchema>) {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid supplier.');
  const s = await withTransaction(async (session) => {
    const sup = await supplierEntry(ctx, new mongoose.Types.ObjectId(id), 'payment', -rs(input.amount), undefined, session, { method: input.method, note: input.note });
    await recordCash(ctx, { direction: 'out', amount: input.amount, method: input.method, category: 'pharmacy', kind: 'supplier_payment', source: { model: 'Supplier', id: sup._id, label: sup.name }, note: input.note }, session);
    return sup;
  });
  await writeAudit(ctx, { action: 'supplier.payment', entity: 'Supplier', entityId: id, entityLabel: s.name, newValue: { amount: input.amount, method: input.method, balanceAfter: s.balance } });
  return s;
}

export const supplierAdjustSchema = z.object({
  /** + we owe more, − we owe less (rate difference, claim, settlement). */
  amount: z.coerce.number().min(-100_000_000).max(100_000_000).refine((v) => Math.abs(v) >= 1, 'must be at least 1'),
  note: z.string().trim().min(3, 'write a reason').max(200),
});

/** Balance correction with a reason, no cash moves (owner / manager). */
export async function adjustSupplier(ctx: ApiContext, id: string, input: z.infer<typeof supplierAdjustSchema>) {
  ctx.require('canStockAdjust');
  ctx.require('canViewCostPrice');
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid supplier.');
  const before = await Supplier.findOne({ _id: id, businessId: ctx.businessId }).lean();
  if (!before) throw new ApiError(404, 'Supplier not found.');
  const s = await withTransaction((session) => supplierEntry(ctx, before._id, 'adjustment', rs(input.amount), undefined, session, { note: input.note }));
  await writeAudit(ctx, { action: 'supplier.adjust', entity: 'Supplier', entityId: id, entityLabel: s.name, oldValue: before.balance, newValue: s.balance, reason: input.note });
  return s;
}

export async function supplierLedger(ctx: ApiContext, id: string) {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid supplier.');
  const [supplier, rows] = await Promise.all([
    Supplier.findOne({ _id: id, businessId: ctx.businessId }).lean(),
    SupplierTx.find({ businessId: ctx.businessId, supplierId: id }).sort({ at: -1 }).limit(200).lean(),
  ]);
  if (!supplier) throw new ApiError(404, 'Supplier not found.');
  return { supplier, rows };
}

/* ══ Purchases ═════════════════════════════════════════════ */

export const purchaseSchema = z.object({
  supplierId: oid.optional(),
  newSupplier: z.object({ name: z.string().trim().min(2).max(100), phone: zPhone }).optional(),
  supplierInvoice: text(40),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  lines: z
    .array(
      z.object({
        productId: oid,
        batchNumber: z.string().trim().min(1).max(40),
        expiry: z.string().trim().min(4).max(10),
        packs: z.coerce.number().int().min(0).max(100000).default(0),
        loose: z.coerce.number().int().min(0).max(1000000).default(0),
        bonus: z.coerce.number().int().min(0).max(1000000).default(0),
        packCost: money,
      }),
    )
    .min(1)
    .max(200),
  discount: money.default(0),
  /** Sales tax / GST on the bill. */
  tax: money.default(0),
  /** Freight / delivery charged by the supplier. */
  freight: money.default(0),
  paid: money.default(0),
  paidMethod: z.enum(['cash', 'easypaisa', 'jazzcash', 'bank', 'cheque']).default('cash'),
  notes: text(300),
});

/** Stock in: batches added, supplier owes / is paid, ledger + audit (handover 6.5). */
export async function createPurchase(ctx: ApiContext, input: z.infer<typeof purchaseSchema>) {
  if (!input.supplierId && !input.newSupplier) throw new ApiError(400, 'Pick or add a supplier.');
  if (input.date > pkDate()) throw new ApiError(400, 'Purchase date cannot be in the future.');

  const products = await Product.find({ _id: { $in: input.lines.map((l) => l.productId) }, businessId: ctx.businessId, isDeleted: false }).lean();
  const byId = new Map(products.map((p) => [String(p._id), p]));
  const lines = input.lines.map((l, i) => {
    const p = byId.get(l.productId);
    if (!p) throw new ApiError(404, `Line ${i + 1}: medicine not found.`);
    const expiry = normalizeExpiry(l.expiry);
    if (!expiry) throw new ApiError(400, `Line ${i + 1}: expiry must look like 03/27 or 2027-03-31.`);
    if (expiry < pkDate()) throw new ApiError(400, `Line ${i + 1}: this batch has already expired.`);
    const paidUnits = l.packs * p.unitsPerPack + l.loose;
    const quantity = paidUnits + l.bonus;
    if (quantity <= 0) throw new ApiError(400, `Line ${i + 1}: enter packs or loose quantity.`);
    const lineTotalCost = rs(l.packs * l.packCost + (l.loose * l.packCost) / p.unitsPerPack);
    return {
      productId: p._id,
      name: p.name,
      batchNumber: l.batchNumber,
      expiry,
      packs: l.packs,
      loose: l.loose,
      bonus: l.bonus,
      quantity,
      packCost: rs(l.packCost),
      unitCost: Math.round((lineTotalCost / quantity) * 100) / 100,
      lineTotal: lineTotalCost,
    };
  });
  const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);
  const discount = Math.min(rs(input.discount), subtotal);
  const tax = rs(input.tax);
  const freight = rs(input.freight);
  const total = subtotal - discount + tax + freight;
  const paid = Math.min(rs(input.paid), total);

  const purchase = await withTransaction(async (session) => {
    const supplier = input.supplierId
      ? await Supplier.findOne({ _id: input.supplierId, businessId: ctx.businessId }).session(session ?? null)
      : await saveSupplier(ctx, { name: input.newSupplier!.name, phone: input.newSupplier!.phone, isActive: true } as never, undefined, session);
    if (!supplier) throw new ApiError(404, 'Supplier not found.');
    const purchaseNumber = await nextSequence(ctx.businessId, PURCHASE_SEQ, { session });
    const _id = new mongoose.Types.ObjectId();
    const label = `P-${String(purchaseNumber).padStart(4, '0')}`;

    for (const l of lines) {
      const batchId = new mongoose.Types.ObjectId();
      (l as typeof l & { batchId?: mongoose.Types.ObjectId }).batchId = batchId;
      await Product.updateOne(
        { _id: l.productId },
        {
          $push: { batches: { _id: batchId, branchId: ctx.branchId, batchNumber: l.batchNumber, expiry: l.expiry, quantity: l.quantity, purchasePrice: l.unitCost, supplierId: supplier._id, purchaseId: _id } },
          $set: { purchasePrice: l.unitCost },
        },
        { session },
      );
      await StockMove.create(
        [{ businessId: ctx.businessId, branchId: ctx.branchId, productId: l.productId, productName: l.name, batchId, batchNumber: l.batchNumber, kind: 'purchase', quantity: l.quantity, value: l.lineTotal, ref: { model: 'Purchase', id: _id, label }, userId: ctx.user.id, userName: ctx.user.name }],
        { session },
      );
    }
    const [doc] = await Purchase.create(
      [
        {
          _id,
          businessId: ctx.businessId,
          branchId: ctx.branchId,
          purchaseNumber,
          supplierId: supplier._id,
          supplierName: supplier.name,
          supplierInvoice: input.supplierInvoice,
          date: input.date,
          lines,
          subtotal,
          discount,
          tax,
          freight,
          total,
          paid,
          paidMethod: paid > 0 ? input.paidMethod : undefined,
          owed: total - paid,
          notes: input.notes,
          createdBy: ctx.user.id,
          createdByName: ctx.user.name,
        },
      ],
      { session },
    );
    // Supplier ledger: + total owed, − what was paid now.
    await supplierEntry(ctx, supplier._id, 'purchase', total, { model: 'Purchase', id: _id, label }, session);
    if (paid > 0) {
      await supplierEntry(ctx, supplier._id, 'payment', -paid, { model: 'Purchase', id: _id, label }, session, { method: input.paidMethod, note: 'Paid with purchase' });
      await recordCash(ctx, { direction: 'out', amount: paid, method: input.paidMethod, category: 'pharmacy', kind: 'purchase_payment', source: { model: 'Purchase', id: _id, label }, note: supplier.name }, session);
    }
    return doc;
  });
  await writeAudit(ctx, {
    action: 'purchase.create',
    entity: 'Purchase',
    entityId: String(purchase._id),
    entityLabel: `P-${String(purchase.purchaseNumber).padStart(4, '0')} · ${purchase.supplierName}`,
    newValue: { total, tax, freight, paid, lines: lines.length },
  });
  return purchase;
}

export async function listPurchases(ctx: ApiContext, from: string, to: string) {
  return Purchase.find({ businessId: ctx.businessId, branchId: ctx.branchId, date: { $gte: from, $lte: to } }).sort({ date: -1, purchaseNumber: -1 }).limit(300).lean();
}

/* ══ Sales (POS) ═══════════════════════════════════════════ */

export const saleSchema = z.object({
  items: z
    .array(
      z.object({
        productId: oid,
        sellUnit: z.enum(['unit', 'pack']).default('unit'),
        qty: z.coerce.number().int().min(1).max(100000),
        discountPct: z.coerce.number().min(0).max(100).default(0),
      }),
    )
    .min(1)
    .max(200),
  billDiscount: money.default(0),
  payments: z.array(z.object({ method: z.enum(PAYMENT_METHODS), amount: money })).max(5).default([]),
  customerId: oid.optional(),
  /** Ward pharmacy: charge to this admission's bill instead of taking money (handover 6.7). */
  admissionId: oid.optional(),
  clientSaleId: z.string().trim().min(6).max(80).optional(),
});

function checkDiscountPct(ctx: ApiContext, pct: number, what: string) {
  if (pct <= 0) return;
  ctx.require('canApplyDiscount');
  const max = ctx.session.sessionUser.permissions.maxDiscountPercent;
  if (pct > max + 0.001) throw new ApiError(403, `${what}: you can give at most ${max}% discount.`);
}

export async function createSale(ctx: ApiContext, input: z.infer<typeof saleSchema>) {
  // Offline-safe: a queued sale sent twice returns the first one.
  if (input.clientSaleId) {
    const dup = await Sale.findOne({ businessId: ctx.businessId, clientSaleId: input.clientSaleId }).lean();
    if (dup) return dup;
  }
  const today = pkDate();
  const products = await Product.find({ _id: { $in: input.items.map((i) => i.productId) }, businessId: ctx.businessId, isDeleted: false }).lean();
  const byId = new Map(products.map((p) => [String(p._id), p]));
  for (const i of input.items) checkDiscountPct(ctx, i.discountPct, byId.get(i.productId)?.name ?? 'Item');

  const sale = await withTransaction(async (session) => {
    // Ward pharmacy needs the admission open (and is never queued offline).
    const adm = input.admissionId
      ? await Admission.findOne({ _id: input.admissionId, businessId: ctx.businessId, branchId: ctx.branchId }).session(session ?? null)
      : null;
    if (input.admissionId && !adm) throw new ApiError(404, 'Admission not found.');
    if (adm && adm.status !== 'admitted') throw new ApiError(400, 'This patient is already discharged.');

    const items = [];
    for (const it of input.items) {
      const p = await Product.findOne({ _id: it.productId, businessId: ctx.businessId }).session(session ?? null);
      if (!p || p.isDeleted || !p.isActive) throw new ApiError(404, `${byId.get(it.productId)?.name ?? 'A medicine'} is not available.`);
      const perUnit = it.sellUnit === 'pack' ? p.unitsPerPack : 1;
      const quantity = it.qty * perUnit;
      const picks = pickFifo(p.batches, ctx.branchId, quantity, today);
      if (!picks) throw new ApiError(400, `Not enough stock of ${p.name}: ${stockOf(p.batches, ctx.branchId, today)} ${p.unit} left (expired stock is not sold).`);
      for (const pick of picks) {
        const b = p.batches.find((x) => String(x._id) === String(pick.batchId))!;
        b.quantity -= pick.quantity;
      }
      await p.save({ session });
      const unitPrice = it.sellUnit === 'pack' ? (p.packSalePrice ?? p.salePrice * p.unitsPerPack) : p.salePrice;
      const total = lineTotal(it.qty, unitPrice, it.discountPct);
      items.push({
        _id: new mongoose.Types.ObjectId(),
        productId: p._id,
        name: p.name,
        sellUnit: it.sellUnit,
        unitLabel: it.sellUnit === 'pack' ? `${p.packName} of ${p.unitsPerPack}` : p.unit,
        displayQty: it.qty,
        quantity,
        unitPrice,
        discountPct: it.discountPct,
        lineTotal: total,
        cost: rs(picks.reduce((s, x) => s + x.quantity * x.unitCost, 0)),
        batches: picks.map((x) => ({ batchId: x.batchId as mongoose.Types.ObjectId, batchNumber: x.batchNumber, expiry: x.expiry, quantity: x.quantity, unitCost: x.unitCost })),
        returnedQty: 0,
      });
    }
    const subtotal = items.reduce((s, i) => s + rs(i.quantity === 0 ? 0 : i.displayQty * i.unitPrice), 0);
    const afterLines = items.reduce((s, i) => s + i.lineTotal, 0);
    const billDiscount = Math.min(rs(input.billDiscount), afterLines);
    if (billDiscount > 0) checkDiscountPct(ctx, (billDiscount / Math.max(1, afterLines)) * 100, 'Bill');
    const grandTotal = afterLines - billDiscount;

    // Payments: money methods + khata for the rest (needs a customer). Ward pharmacy: none.
    let payments: { method: string; amount: number }[] = [];
    const customer = input.customerId
      ? await Patient.findOne({ _id: input.customerId, businessId: ctx.businessId, isDeleted: false }).session(session ?? null).lean()
      : adm
        ? await Patient.findById(adm.patientId).session(session ?? null).lean()
        : null;
    if (!adm) {
      const money = input.payments.filter((p) => p.method !== 'credit' && p.amount > 0).map((p) => ({ method: p.method, amount: rs(p.amount) }));
      const paid = money.reduce((s, p) => s + p.amount, 0);
      if (paid > grandTotal) {
        // Change is given back: only the bill amount is recorded.
        let over = paid - grandTotal;
        for (const p of [...money].reverse()) {
          const cut = Math.min(over, p.amount);
          p.amount -= cut;
          over -= cut;
        }
      }
      payments = money.filter((p) => p.amount > 0);
      const short = grandTotal - payments.reduce((s, p) => s + p.amount, 0);
      if (short > 0) {
        if (!customer) throw new ApiError(400, `Rs. ${short} is not paid. Pick a customer to put it on their khata.`);
        payments.push({ method: 'credit', amount: short });
      }
    }

    const invoiceNumber = invoiceNo(await nextSequence(ctx.businessId, SEQ.sale, { session }));
    const _id = new mongoose.Types.ObjectId();
    let admissionLineId: mongoose.Types.ObjectId | undefined;
    if (adm) {
      admissionLineId = new mongoose.Types.ObjectId();
      adm.charges.push({
        _id: admissionLineId,
        kind: 'pharmacy',
        label: `Pharmacy ${invoiceNumber}: ${items.map((i) => `${i.name} ×${i.displayQty}`).join(', ')}`.slice(0, 300),
        price: grandTotal,
        discount: 0,
        payerShare: adm.payer?.type === 'govt_card' ? 'scheme' : 'patient',
        refunds: [],
        addedBy: ctx.user.id,
        addedByName: ctx.user.name,
        addedAt: new Date(),
      } as never);
      await adm.save({ session });
    }
    const [doc] = await Sale.create(
      [
        {
          _id,
          businessId: ctx.businessId,
          branchId: ctx.branchId,
          type: 'sale',
          invoiceNumber,
          items,
          subtotal,
          lineDiscount: subtotal - afterLines,
          billDiscount,
          grandTotal,
          payments,
          customerId: customer?._id,
          customerName: customer?.name,
          customerPhone: customer?.phone,
          admissionId: adm?._id,
          admissionLabel: adm ? (adm.admissionNumber ? admissionNo(adm.admissionNumber) : erNo(adm.erNumber)) : undefined,
          admissionLineId,
          cashierId: ctx.user.id,
          cashierName: ctx.user.name,
          clientSaleId: input.clientSaleId,
        },
      ],
      { session },
    );
    for (const i of items) {
      for (const b of i.batches) {
        await StockMove.create(
          [{ businessId: ctx.businessId, branchId: ctx.branchId, productId: i.productId, productName: i.name, batchId: b.batchId, batchNumber: b.batchNumber, kind: 'sale', quantity: -b.quantity, value: rs(b.quantity * b.unitCost), ref: { model: 'Sale', id: _id, label: invoiceNumber }, userId: ctx.user.id, userName: ctx.user.name }],
          { session },
        );
      }
    }
    // Money → ledger. Ward sales are counted when the IPD bill is paid (handover 6.7).
    for (const p of payments) {
      if (p.method === 'credit') {
        await Patient.updateOne({ _id: customer!._id }, { $inc: { 'credit.currentBalance': p.amount } }, { session });
      }
      await recordCash(
        ctx,
        { direction: 'in', amount: p.amount, method: p.method as PaymentMethod, category: p.method === 'credit' ? 'credit' : 'pharmacy', kind: 'pharmacy_sale', source: { model: 'Sale', id: _id, label: invoiceNumber }, patientId: customer?._id },
        session,
      );
    }
    return doc;
  });
  return sale;
}

export async function listSales(ctx: ApiContext, q: { from: string; to: string; search?: string | null }) {
  const filter: Record<string, unknown> = {
    businessId: ctx.businessId,
    branchId: ctx.branchId,
    createdAt: { $gte: new Date(`${q.from}T00:00:00+05:00`), $lte: new Date(`${q.to}T23:59:59.999+05:00`) },
  };
  const s = (q.search ?? '').trim();
  if (s) {
    delete filter.createdAt;
    const rx = { $regex: escapeRx(s), $options: 'i' };
    filter.$or = [{ invoiceNumber: rx }, { customerName: rx }];
  }
  const rows = await Sale.find(filter).sort({ createdAt: -1 }).limit(300).lean();
  const canCost = ctx.session.sessionUser.permissions.canViewCostPrice;
  return rows.map((r) => (canCost ? r : { ...r, items: r.items.map((i) => ({ ...i, cost: undefined, batches: i.batches.map((b) => ({ ...b, unitCost: undefined })) })) }));
}

export async function getSale(ctx: ApiContext, idOrInvoice: string) {
  const filter = mongoose.isValidObjectId(idOrInvoice) ? { _id: idOrInvoice } : { invoiceNumber: idOrInvoice.trim().toUpperCase() };
  const sale = await Sale.findOne({ businessId: ctx.businessId, ...filter }).lean();
  if (!sale) throw new ApiError(404, 'Invoice not found.');
  const returns = sale.type === 'sale' ? await Sale.find({ businessId: ctx.businessId, originalSaleId: sale._id }).sort({ createdAt: 1 }).lean() : [];
  return { sale, returns };
}

/* ══ Returns ═══════════════════════════════════════════════ */

export const returnSchema = z.object({
  items: z.array(z.object({ itemId: oid, quantity: z.coerce.number().int().min(1) })).min(1),
  reason: z.string().trim().min(3, 'write a reason').max(200),
  refundMethod: z.enum(['cash', 'easypaisa', 'jazzcash', 'credit']).default('cash'),
});

/**
 * Return against a sale: stock goes back to the same batches, money back by
 * `refundMethod` (credit = off the khata). Ward sale: lowers the IPD bill,
 * blocked after discharge (rule 7). Needs canRefund.
 */
export async function returnSale(ctx: ApiContext, saleId: string, input: z.infer<typeof returnSchema>) {
  ctx.require('canRefund');
  if (!mongoose.isValidObjectId(saleId)) throw new ApiError(400, 'Invalid sale.');
  const ret = await withTransaction(async (session) => {
    const sale = await Sale.findOne({ _id: saleId, businessId: ctx.businessId, branchId: ctx.branchId, type: 'sale' }).session(session ?? null);
    if (!sale) throw new ApiError(404, 'Sale not found.');
    const adm = sale.admissionId ? await Admission.findById(sale.admissionId).session(session ?? null) : null;
    if (adm && adm.status !== 'admitted') throw new ApiError(400, 'The patient is discharged: ward medicines can no longer be returned.');

    const afterLines = sale.items.reduce((s, i) => s + i.lineTotal, 0);
    const billFactor = afterLines > 0 ? sale.grandTotal / afterLines : 1; // spreads the bill discount
    const retItems = [];
    let amount = 0;
    for (const r of input.items) {
      const item = sale.items.find((i) => String(i._id) === r.itemId);
      if (!item) throw new ApiError(404, 'Item not on this sale.');
      const left = item.quantity - item.returnedQty;
      if (r.quantity > left) throw new ApiError(400, `${item.name}: only ${left} ${item.sellUnit === 'pack' ? 'units' : item.unitLabel ?? 'units'} can be returned.`);
      // Put back into the batches it came from, latest-expiry first.
      let back = r.quantity;
      const p = await Product.findById(item.productId).session(session ?? null);
      const taken: { batchId: mongoose.Types.ObjectId; batchNumber?: string; expiry?: string; quantity: number; unitCost: number }[] = [];
      for (const b of [...item.batches].reverse()) {
        if (back <= 0) break;
        const n = Math.min(back, b.quantity);
        const batch = p?.batches.find((x) => x._id.equals(b.batchId));
        if (batch) batch.quantity += n;
        // Copy fields one by one: spreading a Mongoose subdocument loses them.
        taken.push({ batchId: b.batchId, batchNumber: b.batchNumber, expiry: b.expiry, quantity: n, unitCost: b.unitCost });
        back -= n;
      }
      if (p) await p.save({ session });
      item.returnedQty += r.quantity;
      const value = rs((item.lineTotal / item.quantity) * r.quantity * billFactor);
      amount += value;
      retItems.push({ productId: item.productId, name: item.name, sellUnit: 'unit' as const, unitLabel: item.unitLabel, displayQty: r.quantity, quantity: r.quantity, unitPrice: rs(value / r.quantity), discountPct: 0, lineTotal: value, cost: rs(taken.reduce((s, b) => s + b.quantity * b.unitCost, 0)), batches: taken, originalItemId: item._id, returnedQty: 0 });
    }
    sale.returnedAmount += amount;
    await sale.save({ session });

    const year = Number(pkDate().slice(0, 4));
    const invoiceNumber = returnNo(year, await nextSequence(ctx.businessId, SEQ.saleReturn(year), { session }));
    const _id = new mongoose.Types.ObjectId();
    const refundMethod = adm ? 'credit' : input.refundMethod;
    if (!adm && refundMethod === 'credit' && !sale.customerId) throw new ApiError(400, 'This sale has no customer khata. Refund by cash instead.');
    if (!adm && refundMethod !== 'credit') checkRefundLimit(ctx, amount);
    const [doc] = await Sale.create(
      [
        {
          _id,
          businessId: ctx.businessId,
          branchId: ctx.branchId,
          type: 'return',
          invoiceNumber,
          originalSaleId: sale._id,
          items: retItems,
          subtotal: amount,
          grandTotal: amount,
          payments: adm ? [] : [{ method: refundMethod, amount }],
          customerId: sale.customerId,
          customerName: sale.customerName,
          admissionId: sale.admissionId,
          admissionLabel: sale.admissionLabel,
          cashierId: ctx.user.id,
          cashierName: ctx.user.name,
          reason: input.reason,
        },
      ],
      { session },
    );
    for (const i of retItems) {
      for (const b of i.batches) {
        await StockMove.create(
          [{ businessId: ctx.businessId, branchId: ctx.branchId, productId: i.productId, productName: i.name, batchId: b.batchId, batchNumber: b.batchNumber, kind: 'return', quantity: b.quantity, value: rs(b.quantity * b.unitCost), ref: { model: 'Sale', id: _id, label: invoiceNumber }, reason: input.reason, userId: ctx.user.id, userName: ctx.user.name }],
          { session },
        );
      }
    }
    if (adm) {
      // Ward return lowers the IPD bill line (refund entry on that line).
      const line = adm.charges.find((c) => sale.admissionLineId && c._id.equals(sale.admissionLineId));
      if (line) line.refunds.push({ amount, reason: `Return ${invoiceNumber}: ${input.reason}`, at: new Date(), by: ctx.user.id, byName: ctx.user.name } as never);
      await adm.save({ session });
    } else {
      if (refundMethod === 'credit') await Patient.updateOne({ _id: sale.customerId }, { $inc: { 'credit.currentBalance': -amount } }, { session });
      await recordCash(ctx, { direction: 'out', amount, method: refundMethod as PaymentMethod, category: refundMethod === 'credit' ? 'credit' : 'pharmacy', kind: 'pharmacy_return', source: { model: 'Sale', id: _id, label: invoiceNumber }, patientId: sale.customerId, note: input.reason }, session);
    }
    return doc;
  });
  await writeAudit(ctx, { action: 'sale.return', entity: 'Sale', entityId: String(ret._id), entityLabel: `${ret.invoiceNumber} (of sale)`, newValue: { amount: ret.grandTotal }, reason: input.reason });
  return ret;
}

/* ══ Stock adjust / write-off ══════════════════════════════ */

const OUT_VALUES = STOCK_OUT_REASONS.map((r) => r.value) as [string, ...string[]];

export const adjustSchema = z.object({
  batchId: oid,
  /** 'adjust' = physical count; anything else is a stock-out reason (STOCK_OUT_REASONS). */
  kind: z.enum(['adjust', ...OUT_VALUES] as [string, ...string[]]),
  /** adjust: the counted quantity; otherwise: how many go out. */
  quantity: z.coerce.number().int().min(0).max(10_000_000),
  reason: z.string().trim().min(3, 'write a reason').max(200),
  /** Return to supplier / recall: who takes it back (defaults to the batch's supplier). */
  supplierId: oid.optional(),
});

export async function adjustStock(ctx: ApiContext, productId: string, input: z.infer<typeof adjustSchema>) {
  ctx.require(input.kind === 'adjust' ? 'canStockAdjust' : 'canWriteOffDamage');
  const out = STOCK_OUT_REASONS.find((r) => r.value === input.kind);
  const moveKind = out ? out.kind : 'adjust';
  const res = await withTransaction(async (session) => {
    const p = await Product.findOne({ _id: productId, businessId: ctx.businessId, isDeleted: false }).session(session ?? null);
    if (!p) throw new ApiError(404, 'Medicine not found.');
    const b = p.batches.find((x) => String(x._id) === input.batchId && x.branchId.equals(ctx.branchId));
    if (!b) throw new ApiError(404, 'Batch not found in this branch.');
    const before = b.quantity;
    const delta = input.kind === 'adjust' ? input.quantity - before : -Math.min(input.quantity, before);
    if (input.kind !== 'adjust' && input.quantity > before) throw new ApiError(400, `Only ${before} in this batch.`);
    if (delta === 0) throw new ApiError(400, 'Nothing changes.');
    b.quantity = before + delta;
    await p.save({ session });
    const value = rs(Math.abs(delta) * b.purchasePrice);
    const reason = out ? `${out.label}: ${input.reason}` : input.reason;
    let ref: { model: string; id: mongoose.Types.ObjectId; label: string } | undefined;
    if (moveKind === 'supplier_return') {
      const supplierId = input.supplierId ? new mongoose.Types.ObjectId(input.supplierId) : b.supplierId;
      if (!supplierId) throw new ApiError(400, 'Pick the supplier who takes this stock back.');
      // We owe them less by what this stock cost us.
      const sup = await supplierEntry(ctx, supplierId, 'return', -value, { model: 'Product', id: p._id, label: `${p.name} · batch ${b.batchNumber} × ${-delta}` }, session, { note: reason });
      ref = { model: 'Supplier', id: sup._id, label: sup.name };
    }
    await StockMove.create(
      [{ businessId: ctx.businessId, branchId: ctx.branchId, productId: p._id, productName: p.name, batchId: b._id, batchNumber: b.batchNumber, kind: moveKind, quantity: delta, value, ref, reason, userId: ctx.user.id, userName: ctx.user.name }],
      { session },
    );
    return { p, b, before, delta };
  });
  await writeAudit(ctx, {
    action: input.kind === 'adjust' ? 'stock.adjust' : moveKind === 'supplier_return' ? 'stock.supplier_return' : 'stock.write_off',
    entity: 'Product',
    entityId: productId,
    entityLabel: `${res.p.name} · batch ${res.b.batchNumber}`,
    oldValue: res.before,
    newValue: res.before + res.delta,
    reason: input.reason,
  });
  return view(ctx, res.p.toObject() as ProductDoc);
}

export async function stockMoves(ctx: ApiContext, q: { from: string; to: string; kind?: string | null }) {
  const filter: Record<string, unknown> = {
    businessId: ctx.businessId,
    branchId: ctx.branchId,
    at: { $gte: new Date(`${q.from}T00:00:00+05:00`), $lte: new Date(`${q.to}T23:59:59.999+05:00`) },
  };
  if (q.kind && q.kind !== 'all') filter.kind = q.kind;
  return StockMove.find(filter).sort({ at: -1 }).limit(500).lean();
}

/** Stock health for the Medicines screen: expiry risk, low / out of stock, write-offs this month. */
export async function stockSummary(ctx: ApiContext) {
  const canCost = ctx.session.sessionUser.permissions.canViewCostPrice;
  const today = pkDate();
  const d30 = addDays(today, 30);
  const d90 = addDays(today, 90);
  const rows = await Product.find({ businessId: ctx.businessId, isDeleted: false }).select('isActive lowStockThreshold batches').lean();
  const bucket = () => ({ count: 0, qty: 0, value: 0 });
  const out = { expired: bucket(), within30: bucket(), within90: bucket(), stockValue: 0, low: 0, outOfStock: 0, products: 0 };
  for (const p of rows) {
    if (!p.isActive) continue;
    out.products++;
    const mine = p.batches.filter((b) => b.branchId.equals(ctx.branchId) && b.quantity > 0);
    const seen = new Set<string>();
    for (const b of mine) {
      const v = b.quantity * b.purchasePrice;
      const key = b.expiry < today ? 'expired' : b.expiry <= d30 ? 'within30' : b.expiry <= d90 ? 'within90' : null;
      if (key) {
        out[key].qty += b.quantity;
        out[key].value += v;
        if (!seen.has(key)) out[key].count++;
        seen.add(key);
      }
      if (b.expiry >= today) out.stockValue += v;
    }
    const stock = stockOf(p.batches, ctx.branchId, today);
    if (stock <= 0) out.outOfStock++;
    else if (stock <= p.lowStockThreshold) out.low++;
  }
  const monthStart = new Date(`${today.slice(0, 8)}01T00:00:00+05:00`);
  const losses = await StockMove.aggregate<{ _id: string; value: number; qty: number }>([
    { $match: { businessId: ctx.businessId, branchId: ctx.branchId, kind: { $in: ['damage', 'expired', 'loss', 'internal', 'supplier_return'] }, at: { $gte: monthStart } } },
    { $group: { _id: '$kind', value: { $sum: '$value' }, qty: { $sum: '$quantity' } } },
  ]);
  const money = (x: number) => (canCost ? Math.round(x) : null);
  const b = (x: { count: number; qty: number; value: number }) => ({ count: x.count, qty: x.qty, value: money(x.value) });
  return {
    expired: b(out.expired),
    within30: b(out.within30),
    within90: b(out.within90),
    stockValue: money(out.stockValue),
    low: out.low,
    outOfStock: out.outOfStock,
    products: out.products,
    thisMonthOut: losses.map((l) => ({ kind: l._id, qty: -l.qty, value: money(l.value) })),
  };
}

export const importProductsSchema = z.object({
  rows: z.array(z.record(z.string(), z.unknown())).min(1).max(3000),
  /** Update medicines that already exist (matched by barcode, then name). */
  overwrite: z.boolean().default(false),
});

/** Bulk add medicines from a CSV sheet (no stock: stock comes in through purchases). */
export async function importProducts(ctx: ApiContext, input: z.infer<typeof importProductsSchema>) {
  ctx.require('canStockAdjust');
  const existing = await Product.find({ businessId: ctx.businessId, isDeleted: false }).select('name barcode').lean();
  const byName = new Map(existing.map((p) => [p.name.trim().toLowerCase(), p._id]));
  const byCode = new Map(existing.filter((p) => p.barcode).map((p) => [p.barcode!, p._id]));
  const errors: { row: number; message: string }[] = [];
  let added = 0;
  let updated = 0;
  let skipped = 0;
  const yes = (v: unknown) => /^(y|yes|true|1|rx)$/i.test(String(v ?? '').trim());
  for (const [i, raw] of input.rows.entries()) {
    const form = MEDICINE_FORMS.find((f) => f.toLowerCase() === String(raw.form ?? '').trim().toLowerCase()) ?? 'Other';
    const parsed = productSchema.safeParse({
      ...raw,
      form: raw.form ? form : undefined,
      prescriptionRequired: yes(raw.prescriptionRequired),
      packSalePrice: raw.packSalePrice === '' ? undefined : raw.packSalePrice,
    });
    if (!parsed.success) {
      errors.push({ row: i + 2, message: parsed.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ') });
      continue;
    }
    const d = parsed.data;
    const id = (d.barcode && byCode.get(d.barcode)) || byName.get(d.name.trim().toLowerCase());
    if (id && !input.overwrite) {
      skipped++;
      continue;
    }
    try {
      if (id) {
        await Product.updateOne({ _id: id }, { $set: { ...d, barcode: d.barcode || undefined } });
        updated++;
      } else {
        const doc = await Product.create({ businessId: ctx.businessId, ...d, barcode: d.barcode || undefined });
        byName.set(d.name.trim().toLowerCase(), doc._id);
        if (d.barcode) byCode.set(d.barcode, doc._id);
        added++;
      }
    } catch (err) {
      errors.push({ row: i + 2, message: (err as { code?: number }).code === 11000 ? 'barcode already used by another medicine' : 'could not save' });
    }
  }
  await writeAudit(ctx, { action: 'product.import', entity: 'Product', entityLabel: `CSV import: ${added} added, ${updated} updated`, newValue: { added, updated, skipped, errors: errors.length } });
  return { added, updated, skipped, errors: errors.slice(0, 50) };
}

/** Open admissions, for "charge to ward" at the POS. */
export async function openAdmissions(ctx: ApiContext) {
  const rows = await Admission.find({ businessId: ctx.businessId, branchId: ctx.branchId, status: 'admitted' }).select('admissionNumber erNumber patientSnapshot stays').lean();
  return rows.map((a) => ({
    _id: String(a._id),
    label: a.admissionNumber ? admissionNo(a.admissionNumber) : erNo(a.erNumber),
    patient: a.patientSnapshot.name,
    bed: a.stays.at(-1) ? `${a.stays.at(-1)!.wardName} · ${a.stays.at(-1)!.bedName}` : '',
  }));
}

export type { SaleDoc };
